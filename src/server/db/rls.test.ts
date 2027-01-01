import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Loads the real migrations into an in-process Postgres and proves tenant isolation offline.
 * The `auth` schema and the three Supabase roles are stubbed the way Supabase defines them.
 */
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create publication supabase_realtime;
  grant usage on schema public, auth to anon, authenticated, service_role;
  -- Supabase grants table privileges on everything in public by default; RLS is the gate.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
`;

const ALICE = "00000000-0000-4000-8000-00000000000a"; // owner of society A
const BOB = "00000000-0000-4000-8000-00000000000b"; // owner of society B
const CARA = "00000000-0000-4000-8000-00000000000c"; // committee in A
const VIC = "00000000-0000-4000-8000-00000000000d"; // viewer in A
const DAN = "00000000-0000-4000-8000-00000000000e"; // no society

const CONTENT = JSON.stringify({ facts: {}, riskItems: [], budgetItems: [], faqItems: [] });
const sha256 = async (text: string) =>
  Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).toString("hex");

let db: PGlite;
let societyA: string;
let societyB: string;
let eventA: string;
let eventB: string;
let demoEvent: string;

type Actor = string | "anon" | "service";

/** Runs SQL as a Supabase role inside a transaction that is always rolled back unless `commit` is set. */
async function as<T = Record<string, unknown>>(actor: Actor, sql: string, params: unknown[] = [], commit = false) {
  await db.exec("begin");
  try {
    if (actor === "service") await db.exec("set local role service_role");
    else if (actor === "anon") await db.exec("set local role anon");
    else {
      await db.exec("set local role authenticated");
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [actor]);
    }
    const result = await db.query<T>(sql, params);
    await db.exec(commit ? "commit" : "rollback");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}
const write = <T = Record<string, unknown>>(actor: Actor, sql: string, params: unknown[] = []) =>
  as<T>(actor, sql, params, true);
const count = async (actor: Actor, table: string) =>
  Number((await as<{ n: number }>(actor, `select count(*)::int as n from public.${table}`)).rows[0].n);

const insertEvent = (societyId: string, userId: string) =>
  `insert into public.events (society_id, university_id, body_id, title, academic_year, content, created_by)
   values ('${societyId}', 'imperial', 'icu', 'Trip', '2026/27', '${CONTENT}', '${userId}') returning id`;

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.exec(SUPABASE_STUB);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, file), "utf8"));

  for (const [id, email] of [
    [ALICE, "alice@example.test"],
    [BOB, "bob@example.test"],
    [CARA, "cara@example.test"],
    [VIC, "vic@example.test"],
    [DAN, "dan@example.test"],
  ]) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  }

  const created = (name: string, user: string) =>
    write<{ id: string }>(user, "select public.create_society($1, 'imperial', 'icu') as id", [name]);
  societyA = (await created("Society A", ALICE)).rows[0].id;
  societyB = (await created("Society B", BOB)).rows[0].id;

  await write("service", "insert into public.society_members (society_id, user_id, role) values ($1, $2, 'committee')", [societyA, CARA]);
  await write("service", "insert into public.society_members (society_id, user_id, role) values ($1, $2, 'viewer')", [societyA, VIC]);

  eventA = (await write<{ id: string }>(ALICE, insertEvent(societyA, ALICE))).rows[0].id;
  eventB = (await write<{ id: string }>(BOB, insertEvent(societyB, BOB))).rows[0].id;
  demoEvent = (
    await write<{ id: string }>(
      "service",
      `insert into public.events (is_demo, university_id, body_id, title, academic_year, content)
       values (true, 'exeter', 'guild', 'Demo ball', '2026/27', '${CONTENT}') returning id`,
    )
  ).rows[0].id;
  await write("service", "insert into public.faq_questions (event_id, question) values ($1, 'Is there parking?')", [eventA]);
  await write("service", "insert into public.faq_questions (event_id, question) values ($1, 'What time?')", [eventB]);
}, 60_000);

describe("schema hygiene", () => {
  it("has RLS enabled on every public table", async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("has no policy that grants anon anything", async () => {
    const { rows } = await db.query<{ tablename: string; cmd: string; qual: string }>(
      `select tablename, cmd, qual from pg_policies
       where schemaname = 'public' and 'anon' = any (roles)
         and not (qual = 'false' and coalesce(with_check, 'false') = 'false')`,
    );
    expect(rows).toEqual([]);
  });

  it("pins search_path on every function it defines", async () => {
    const { rows } = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private')
         and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`,
    );
    expect(rows).toEqual([]);
  });

  it("creates a profile for every new auth user", async () => {
    expect(await count("service", "profiles")).toBe(5);
  });
});

describe("anonymous visitors", () => {
  it("cannot list demo events: the server serves one by id", async () => {
    await expect(count("anon", "events")).rejects.toThrow(/permission denied/);
    const { rows } = await as<{ id: string }>("service", "select id from public.events where id = $1", [demoEvent]);
    expect(rows).toHaveLength(1);
  });

  it.each(["profiles", "societies", "society_members", "society_invites", "faq_questions", "reminder_log", "email_outbox", "rate_limits", "ai_telemetry"])(
    "cannot read %s",
    async (table) => {
      await expect(count("anon", table)).rejects.toThrow(/permission denied/);
    },
  );

  it("no longer has the legacy demo tables", async () => {
    await expect(count("anon", "event_plans")).rejects.toThrow(/does not exist/);
  });

  it("cannot write events, even demo ones", async () => {
    await expect(
      as("anon", `insert into public.events (is_demo, university_id, body_id, title, academic_year, content)
                  values (true, 'imperial', 'icu', 'x', '2026/27', '${CONTENT}')`),
    ).rejects.toThrow(/permission denied/);
    await expect(as("anon", "update public.events set title = 'x'")).rejects.toThrow(/permission denied/);
    await expect(as("anon", "delete from public.events")).rejects.toThrow(/permission denied/);
  });

  it("cannot call the RPCs", async () => {
    await expect(as("anon", "select public.create_society('Nope', 'imperial', 'icu')")).rejects.toThrow(/permission denied/);
    await expect(as("anon", "select public.accept_invite('x')")).rejects.toThrow(/permission denied/);
    await expect(as("anon", "select public.take_rate_limit('k', 60, 1)")).rejects.toThrow(/permission denied/);
  });

  it("can call the keep-alive, which reads no table", async () => {
    const { rows } = await as<{ ok: boolean }>("anon", "select public.keepalive() as ok");
    expect(rows).toEqual([{ ok: true }]);
  });
});

describe("tenant isolation", () => {
  it("shows each member only their own society, members, events and questions", async () => {
    expect((await as<{ id: string }>(ALICE, "select id from public.societies")).rows.map((r) => r.id)).toEqual([societyA]);
    expect((await as<{ id: string }>(BOB, "select id from public.societies")).rows.map((r) => r.id)).toEqual([societyB]);
    expect(await count(ALICE, "society_members")).toBe(3);
    expect(await count(BOB, "society_members")).toBe(1);
    const aliceEvents = (await as<{ id: string }>(ALICE, "select id from public.events")).rows.map((r) => r.id);
    expect(aliceEvents).toEqual([eventA]);
    expect((await as<{ question: string }>(BOB, "select question from public.faq_questions")).rows).toEqual([{ question: "What time?" }]);
  });

  it("shows a user with no society nothing but their own profile", async () => {
    expect(await count(DAN, "societies")).toBe(0);
    expect(await count(DAN, "society_members")).toBe(0);
    expect(await count(DAN, "faq_questions")).toBe(0);
    expect(await count(DAN, "events")).toBe(0);
    expect((await as<{ id: string }>(DAN, "select id from public.profiles")).rows.map((r) => r.id)).toEqual([DAN]);
  });

  it("shows profiles of co-members only", async () => {
    const ids = (await as<{ id: string }>(ALICE, "select id from public.profiles order by id")).rows.map((r) => r.id);
    expect(ids).toEqual([ALICE, CARA, VIC]);
  });

  it("blocks writes into another society", async () => {
    await expect(as(ALICE, insertEvent(societyB, ALICE))).rejects.toThrow(/row-level security/);
    expect((await as(ALICE, "update public.events set title = 'Hacked' where id = $1", [eventB])).affectedRows).toBe(0);
    expect((await as(ALICE, "delete from public.events where id = $1", [eventB])).affectedRows).toBe(0);
    expect((await as(ALICE, "update public.societies set name = 'Hacked' where id = $1", [societyB])).affectedRows).toBe(0);
    expect((await as(ALICE, "delete from public.society_members where society_id = $1", [societyB])).affectedRows).toBe(0);
    expect((await as(ALICE, "update public.faq_questions set resolved_at = now()")).affectedRows).toBe(1);
  });

  it("does not let anyone move an event to another society or turn it into a demo", async () => {
    await expect(as(ALICE, "update public.events set society_id = $1 where id = $2", [societyB, eventA])).rejects.toThrow(/permission denied/);
    await expect(as(ALICE, "update public.events set is_demo = true where id = $1", [eventA])).rejects.toThrow(/permission denied/);
    await expect(as("service", "update public.events set society_id = $1 where id = $2", [societyB, eventA])).rejects.toThrow(/immutable/);
  });

  it("only lets a clone point at an event in the same society", async () => {
    const clone = (from: string) =>
      as(ALICE, `insert into public.events (society_id, university_id, body_id, title, academic_year, content, created_by, cloned_from)
                 values ($1, 'imperial', 'icu', 'Clone', '2027/28', $2, $3, $4)`, [societyA, CONTENT, ALICE, from]);
    await expect(clone(eventA)).resolves.toBeTruthy();
    // Same error whether the foreign event exists or not.
    await expect(clone(eventB)).rejects.toThrow(/same society/);
    await expect(clone("00000000-0000-4000-8000-0000000000ff")).rejects.toThrow(/same society/);
    await expect(clone(demoEvent)).rejects.toThrow(/same society/);
  });

  it("does not let signed-in users edit or delete demo events", async () => {
    expect((await as(ALICE, "update public.events set title = 'x' where id = $1", [demoEvent])).affectedRows).toBe(0);
    expect((await as(ALICE, "delete from public.events where id = $1", [demoEvent])).affectedRows).toBe(0);
  });

  it("does not let users insert themselves into a society", async () => {
    await expect(
      as(DAN, "insert into public.society_members (society_id, user_id, role) values ($1, $2, 'owner')", [societyA, DAN]),
    ).rejects.toThrow(/permission denied/);
  });

  it("keeps service tables closed to signed-in users", async () => {
    for (const table of ["reminder_log", "request_reminder_log", "email_outbox", "rate_limits", "ai_telemetry"]) {
      await expect(count(ALICE, table)).rejects.toThrow(/permission denied/);
    }
    await expect(as(ALICE, "select public.take_rate_limit('k', 60, 1)")).rejects.toThrow(/permission denied/);
  });
});

describe("roles", () => {
  it("lets committee create and edit events", async () => {
    await expect(as(CARA, insertEvent(societyA, CARA))).resolves.toBeTruthy();
    expect((await as(CARA, "update public.events set title = 'Renamed' where id = $1", [eventA])).affectedRows).toBe(1);
  });

  it("keeps viewers read-only", async () => {
    expect(await count(VIC, "events")).toBe(1);
    await expect(as(VIC, insertEvent(societyA, VIC))).rejects.toThrow(/row-level security/);
    expect((await as(VIC, "update public.events set title = 'x' where id = $1", [eventA])).affectedRows).toBe(0);
    expect((await as(VIC, "delete from public.events where id = $1", [eventA])).affectedRows).toBe(0);
    expect((await as(VIC, "update public.faq_questions set resolved_at = now()")).affectedRows).toBe(0);
  });

  it("stops authors recording someone else as the creator", async () => {
    await expect(as(CARA, insertEvent(societyA, ALICE))).rejects.toThrow(/row-level security/);
  });

  it("reserves role changes, renames and invites for owners", async () => {
    const promote = "update public.society_members set role = 'owner' where society_id = $1 and user_id = $2";
    expect((await as(CARA, promote, [societyA, CARA])).affectedRows).toBe(0);
    expect((await as(ALICE, promote, [societyA, CARA])).affectedRows).toBe(1);
    expect((await as(CARA, "update public.societies set name = 'x1' where id = $1", [societyA])).affectedRows).toBe(0);
    expect(await count(CARA, "society_invites")).toBe(0);
    await expect(
      as(CARA, `insert into public.society_invites (society_id, email, role, token_hash, invited_by, expires_at)
                values ($1, 'x@example.test', 'owner', $2, $3, now() + interval '1 day')`, [societyA, "a".repeat(64), CARA]),
    ).rejects.toThrow(/row-level security/);
  });

  it("lets members leave but never removes the last owner", async () => {
    const leave = "delete from public.society_members where society_id = $1 and user_id = $2";
    expect((await as(VIC, leave, [societyA, VIC])).affectedRows).toBe(1);
    expect((await as(VIC, leave, [societyA, CARA])).affectedRows).toBe(0);
    await expect(as(ALICE, leave, [societyA, ALICE])).rejects.toThrow(/at least one owner/);
    await expect(
      as(ALICE, "update public.society_members set role = 'viewer' where society_id = $1 and user_id = $2", [societyA, ALICE]),
    ).rejects.toThrow(/at least one owner/);
  });

  it("lets an owner delete the society and cascades its data", async () => {
    await db.exec("begin");
    await db.exec("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [BOB]);
    await db.query("delete from public.societies where id = $1", [societyB]);
    await db.exec("reset role");
    const left = await db.query<{ n: number }>("select count(*)::int as n from public.events where id = $1", [eventB]);
    await db.exec("rollback");
    expect(left.rows[0].n).toBe(0);
  });
});

describe("requests", () => {
  const insertRequest = (societyId: string, userId: string, processId = "imperial.room-booking") =>
    `insert into public.requests (society_id, process_id, title, created_by)
     values ('${societyId}', '${processId}', 'Room for training', '${userId}') returning id`;
  let requestA: string;
  let requestB: string;

  beforeAll(async () => {
    requestA = (await write<{ id: string }>(ALICE, insertRequest(societyA, ALICE))).rows[0].id;
    requestB = (await write<{ id: string }>(BOB, insertRequest(societyB, BOB))).rows[0].id;
  });

  it("shows each society only its own requests and anonymous visitors none", async () => {
    expect(await count(ALICE, "requests")).toBe(1);
    expect(await count(BOB, "requests")).toBe(1);
    expect(await count(DAN, "requests")).toBe(0);
    expect((await as(ALICE, "select id from public.requests where id = $1", [requestB])).rows).toHaveLength(0);
    await expect(count("anon", "requests")).rejects.toThrow(/permission denied/);
    await expect(as("anon", insertRequest(societyA, ALICE))).rejects.toThrow(/permission denied/);
  });

  it("blocks writes into another society", async () => {
    await expect(as(ALICE, insertRequest(societyB, ALICE))).rejects.toThrow(/row-level security/);
    await expect(as(DAN, insertRequest(societyA, DAN))).rejects.toThrow(/row-level security/);
    expect((await as(ALICE, "update public.requests set title = 'Hacked' where id = $1", [requestB])).affectedRows).toBe(0);
    expect((await as(ALICE, "delete from public.requests where id = $1", [requestB])).affectedRows).toBe(0);
  });

  it("lets owners and committee create, edit and delete, and keeps viewers read-only", async () => {
    await expect(as(CARA, insertRequest(societyA, CARA))).resolves.toBeTruthy();
    expect((await as(CARA, "update public.requests set title = 'Renamed' where id = $1", [requestA])).affectedRows).toBe(1);
    expect((await as(CARA, "delete from public.requests where id = $1", [requestA])).affectedRows).toBe(1);
    expect(await count(VIC, "requests")).toBe(1);
    await expect(as(VIC, insertRequest(societyA, VIC))).rejects.toThrow(/row-level security/);
    expect((await as(VIC, "update public.requests set title = 'x' where id = $1", [requestA])).affectedRows).toBe(0);
    expect((await as(VIC, "delete from public.requests where id = $1", [requestA])).affectedRows).toBe(0);
  });

  it("stops authors recording someone else as the creator", async () => {
    await expect(as(CARA, insertRequest(societyA, ALICE))).rejects.toThrow(/row-level security/);
  });

  it("does not let anyone move a request to another society or process", async () => {
    await expect(as(ALICE, "update public.requests set society_id = $1 where id = $2", [societyB, requestA])).rejects.toThrow(/permission denied/);
    await expect(as(ALICE, "update public.requests set process_id = 'imperial.refund' where id = $1", [requestA])).rejects.toThrow(/permission denied/);
    await expect(as(ALICE, "update public.requests set created_by = $1 where id = $2", [BOB, requestA])).rejects.toThrow(/permission denied/);
    await expect(as("service", "update public.requests set society_id = $1 where id = $2", [societyB, requestA])).rejects.toThrow(/immutable/);
    await expect(as("service", "update public.requests set process_id = 'imperial.refund' where id = $1", [requestA])).rejects.toThrow(/immutable/);
  });

  it("only accepts a process from the society's own union", async () => {
    await expect(as(ALICE, insertRequest(societyA, ALICE, "exeter.room-booking"))).rejects.toThrow(/society's union/);
    await expect(as(ALICE, insertRequest(societyA, ALICE, "imperial.Room Booking"))).rejects.toThrow(/check constraint/);
  });

  it("requires a submitted date exactly when the request has been submitted", async () => {
    const set = (sql: string) => as(ALICE, `update public.requests set ${sql} where id = $1`, [requestA]);
    await expect(set("status = 'submitted'")).rejects.toThrow(/requests_submitted_has_date/);
    await expect(set("submitted_on = '2027-03-01'")).rejects.toThrow(/requests_submitted_has_date/);
    expect((await set("status = 'submitted', submitted_on = '2027-03-01'")).affectedRows).toBe(1);
    await expect(set("status = 'sent', submitted_on = '2027-03-01'")).rejects.toThrow(/check constraint/);
  });

  it("enforces the length limits", async () => {
    const set = (column: string, length: number) =>
      as(ALICE, `update public.requests set ${column} = repeat('x', ${length}) where id = $1`, [requestA]);
    expect((await set("title", 120)).affectedRows).toBe(1);
    await expect(set("title", 121)).rejects.toThrow(/check constraint/);
    await expect(set("title", 0)).rejects.toThrow(/check constraint/);
    await expect(set("reference", 81)).rejects.toThrow(/check constraint/);
    expect((await set("notes", 2000)).affectedRows).toBe(1);
    await expect(set("notes", 2001)).rejects.toThrow(/check constraint/);
  });

  it("removes a society's requests and their reminder log with the society", async () => {
    await db.exec("begin");
    await db.query("insert into public.request_reminder_log (request_id, stage, due_date) values ($1, '3d', '2027-03-01')", [requestB]);
    await db.query("delete from public.societies where id = $1", [societyB]);
    const left = await db.query<{ n: number }>(
      "select (select count(*) from public.requests where id = $1)::int + (select count(*) from public.request_reminder_log)::int as n",
      [requestB],
    );
    await db.exec("rollback");
    expect(left.rows[0].n).toBe(0);
  });

  it("lets an editor set a lead-time case but only in the stored format", async () => {
    const [{ id }] = (await write<{ id: string }>(ALICE, `insert into public.requests (society_id, process_id, title, variant, created_by)
      values ($1, 'imperial.activity-proposal', 'Trip', 'uk-trip', $2) returning id`, [societyA, ALICE])).rows;
    expect((await write(ALICE, "update public.requests set variant = '' where id = $1", [id])).affectedRows).toBe(1);
    await expect(as(ALICE, "update public.requests set variant = 'UK Trip' where id = $1", [id])).rejects.toThrow(/check constraint/);
    await write(ALICE, "delete from public.requests where id = $1", [id]);
  });

  it("stores form answers for editors only, as a bounded object tied to a form", async () => {
    const save = "update public.requests set form_id = $2, answers = $3::jsonb where id = $1";
    const [{ id }] = (await write<{ id: string }>(ALICE, insertRequest(societyA, ALICE))).rows;
    expect((await write(CARA, save, [id, "imperial.caf.room-booking", JSON.stringify({ title: "Grading" })])).affectedRows).toBe(1);
    expect((await as<{ answers: { title: string } }>(VIC, "select answers from public.requests where id = $1", [id])).rows[0].answers.title).toBe("Grading");
    expect((await as(VIC, save, [id, "imperial.caf.room-booking", "{}"])).affectedRows).toBe(0);
    expect((await as(BOB, save, [id, "imperial.caf.room-booking", "{}"])).affectedRows).toBe(0);
    await expect(as(ALICE, save, [id, "Room Booking", "{}"])).rejects.toThrow(/check constraint/);
    await expect(as(ALICE, save, [id, "imperial.caf.room-booking", "[1]"])).rejects.toThrow(/check constraint/);
    await expect(as(ALICE, save, [id, null, JSON.stringify({ title: "x" })])).rejects.toThrow(/requests_answers_need_form/);
    const big = JSON.stringify(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, Array.from({ length: 2400 }, () => Math.random().toString(36)).join("").slice(0, 2400)])));
    await expect(as(ALICE, save, [id, "imperial.caf.room-booking", big])).rejects.toThrow(/check constraint/);
    await write(ALICE, "delete from public.requests where id = $1", [id]);
  });

  it("links a request only to an event of the same society, and keeps it when the event goes", async () => {
    const link = "update public.requests set event_id = $2 where id = $1";
    const [{ id }] = (await write<{ id: string }>(ALICE, insertRequest(societyA, ALICE))).rows;
    const [{ id: ownEvent }] = (await write<{ id: string }>(ALICE, insertEvent(societyA, ALICE))).rows;
    const [{ id: otherEvent }] = (await write<{ id: string }>(BOB, insertEvent(societyB, BOB))).rows;
    const [{ id: demo }] = (await as<{ id: string }>("service", "select id from public.events where is_demo limit 1")).rows.concat(
      (await write<{ id: string }>("service", `insert into public.events (is_demo, university_id, body_id, title, academic_year, content)
        values (true, 'imperial', 'icu', 'Demo', '2026/27', '{"facts":{},"riskItems":[],"budgetItems":[],"faqItems":[]}') returning id`)).rows,
    );
    await expect(as(ALICE, link, [id, otherEvent])).rejects.toThrow(/same society/);
    await expect(as(ALICE, link, [id, demo])).rejects.toThrow(/same society/);
    expect((await as(VIC, link, [id, ownEvent])).affectedRows).toBe(0);
    expect((await write(CARA, link, [id, ownEvent])).affectedRows).toBe(1);
    await expect(
      as(BOB, `insert into public.requests (society_id, process_id, title, event_id, created_by) values ($1, 'imperial.room-booking', 'x', $2, $3)`, [societyB, ownEvent, BOB]),
    ).rejects.toThrow(/same society/);
    // One request per process for an event; a second process on the same event is fine.
    await expect(
      as(ALICE, `insert into public.requests (society_id, process_id, title, event_id, created_by) values ($1, 'imperial.room-booking', 'Copy', $2, $3)`, [societyA, ownEvent, ALICE]),
    ).rejects.toThrow(/requests_event_process_key/);
    const [{ id: second }] = (await write<{ id: string }>(ALICE, `insert into public.requests (society_id, process_id, title, event_id, created_by)
      values ($1, 'imperial.food', 'Food', $2, $3) returning id`, [societyA, ownEvent, ALICE])).rows;
    await write(ALICE, "delete from public.requests where id = $1", [second]);
    // A stranger probing with a real event id learns nothing: it fails the same way as a made-up id.
    const probe = (eventId: string) =>
      as(DAN, `insert into public.requests (society_id, process_id, title, event_id, created_by) values ($1, 'imperial.room-booking', 'x', $2, $3)`, [societyA, eventId, DAN]).then(() => "ok", (e: Error) => e.message);
    expect(await probe(ownEvent)).toBe(await probe("00000000-0000-4000-8000-000000000000"));
    await write(ALICE, "delete from public.events where id = $1", [ownEvent]);
    const kept = (await as<{ event_id: string | null }>(ALICE, "select event_id from public.requests where id = $1", [id])).rows;
    expect(kept).toEqual([{ event_id: null }]);
    await write(ALICE, "delete from public.requests where id = $1", [id]);
    await write(BOB, "delete from public.events where id = $1", [otherEvent]);
  });
});

describe("invites", () => {
  const invite = async (token: string, email: string, expires = "now() + interval '7 days'") =>
    write(
      ALICE,
      `insert into public.society_invites (society_id, email, role, token_hash, invited_by, expires_at)
       values ($1, $2, 'committee', $3, $4, ${expires})`,
      [societyA, email, await sha256(token), ALICE],
    );

  it("joins the invited user once, with the invited role", async () => {
    await invite("token-for-dan", "dan@example.test");
    const joined = await write<{ id: string }>(DAN, "select public.accept_invite('token-for-dan') as id");
    expect(joined.rows[0].id).toBe(societyA);
    const role = await as<{ role: string }>(DAN, "select role from public.society_members where user_id = $1", [DAN]);
    expect(role.rows).toEqual([{ role: "committee" }]);
    await expect(as(DAN, "select public.accept_invite('token-for-dan')")).rejects.toThrow(/invalid or has expired/);
    await write("service", "delete from public.society_members where user_id = $1", [DAN]);
  });

  it("rejects a wrong token, the wrong recipient and an expired invite with the same error", async () => {
    await invite("token-for-bob", "bob@example.test");
    await invite("token-expired", "dan@example.test", "now() - interval '1 minute'");
    await expect(as(DAN, "select public.accept_invite('no-such-token')")).rejects.toThrow(/invalid or has expired/);
    await expect(as(DAN, "select public.accept_invite('token-for-bob')")).rejects.toThrow(/invalid or has expired/);
    await expect(as(DAN, "select public.accept_invite('token-expired')")).rejects.toThrow(/invalid or has expired/);
    expect(await count(DAN, "society_members")).toBe(0);
  });
});

describe("invite hardening", () => {
  const insert = (token: string, email: string, role: string, expires: string) =>
    sha256(token).then((hash) =>
      write(ALICE, `insert into public.society_invites (society_id, email, role, token_hash, invited_by, expires_at)
                    values ($1, $2, '${role}', $3, $4, ${expires})`, [societyA, email, hash, ALICE]),
    );

  it("rejects invites that outlive 14 days", async () => {
    await expect(insert("long", "dan@example.test", "owner", "now() + interval '100 years'")).rejects.toThrow(/society_invites_short_lived/);
  });

  it("raises an existing member's role but never lowers it", async () => {
    await insert("vic-up", "vic@example.test", "committee", "now() + interval '1 day'");
    await write(VIC, "select public.accept_invite('vic-up')");
    await insert("cara-down", "cara@example.test", "viewer", "now() + interval '1 day'");
    await write(CARA, "select public.accept_invite('cara-down')");
    const roles = await as<{ user_id: string; role: string }>("service", "select user_id, role from public.society_members where user_id in ($1, $2) order by user_id", [CARA, VIC]);
    expect(roles.rows.map((r) => r.role)).toEqual(["committee", "committee"]);
    await write("service", "update public.society_members set role = 'viewer' where user_id = $1", [VIC]);
  });

  it("voids an invite once its sender is no longer an owner", async () => {
    await write("service", "insert into public.society_members (society_id, user_id, role) values ($1, $2, 'owner')", [societyA, BOB]);
    await insert("alice-back", "alice@example.test", "owner", "now() + interval '10 days'");
    await write(BOB, "delete from public.society_members where society_id = $1 and user_id = $2", [societyA, ALICE]);
    await expect(as(ALICE, "select public.accept_invite('alice-back')")).rejects.toThrow(/invalid or has expired/);
    // Restore the fixture.
    await write("service", "insert into public.society_members (society_id, user_id, role) values ($1, $2, 'owner')", [societyA, ALICE]);
    await write("service", "delete from public.society_members where society_id = $1 and user_id = $2", [societyA, BOB]);
  });
});

describe("constraints", () => {
  it("forbids a demo with a society and a saved event without one", async () => {
    await expect(
      as("service", `insert into public.events (is_demo, society_id, university_id, body_id, title, academic_year, content)
                     values (true, $1, 'imperial', 'icu', 'x', '2026/27', '${CONTENT}')`, [societyA]),
    ).rejects.toThrow(/events_demo_xor_society/);
    await expect(
      as("service", `insert into public.events (is_demo, university_id, body_id, title, academic_year, content)
                     values (false, 'imperial', 'icu', 'x', '2026/27', '${CONTENT}')`),
    ).rejects.toThrow(/events_demo_xor_society/);
  });

  it("rejects unknown or mismatched university and body ids", async () => {
    await expect(as(DAN, "select public.create_society('Soc', 'hogwarts', 'nope')")).rejects.toThrow(/societies_known_body/);
    await expect(as(DAN, "select public.create_society('Soc', 'imperial', 'guild')")).rejects.toThrow(/societies_known_body/);
    await expect(as(ALICE, "update public.societies set body_id = 'zzz' where id = $1", [societyA])).rejects.toThrow(/permission denied/);
    await expect(
      as(ALICE, `insert into public.events (society_id, university_id, body_id, title, academic_year, content, created_by)
                 values ($1, 'exeter', 'guild', 'x', '2026/27', '${CONTENT}', $2)`, [societyA, ALICE]),
    ).rejects.toThrow(/must match its society/);
  });

  it("rejects event content without the plan sections", async () => {
    await expect(
      as(ALICE, `update public.events set content = '{"anything": 1}' where id = $1`, [eventA]),
    ).rejects.toThrow(/violates check constraint/);
  });

  it("counts rate-limit hits per window", async () => {
    const take = () => write<{ ok: boolean }>("service", "select public.take_rate_limit('test-key', 3600, 2) as ok");
    expect((await take()).rows[0].ok).toBe(true);
    expect((await take()).rows[0].ok).toBe(true);
    expect((await take()).rows[0].ok).toBe(false);
  });
});

describe("merch tables", () => {
  const MERCH_TABLES = [
    "merch_designs", "merch_design_versions", "merch_artwork", "merch_campaigns", "merch_orders",
    "merch_payment_events", "merch_ledger_entries", "merch_supplier_links", "merch_supplier_updates", "merch_payouts",
  ];

  it("covers every merch table in the migration", async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'merch\\_%' order by 1`,
    );
    expect(rows.map((r) => r.relname)).toEqual([...MERCH_TABLES].sort());
  });

  it.each(MERCH_TABLES)("keeps %s closed to anonymous and signed-in users", async (table) => {
    for (const actor of ["anon", ALICE] as const) {
      await expect(count(actor, table)).rejects.toThrow(/permission denied/);
      await expect(as(actor, `delete from public.${table}`)).rejects.toThrow(/permission denied/);
    }
    expect(await count("service", table)).toBe(0);
  });

  it("lets only the server write designs", async () => {
    const insert = "insert into public.merch_designs default values";
    await expect(as("anon", insert)).rejects.toThrow(/permission denied/);
    await expect(as(ALICE, insert)).rejects.toThrow(/permission denied/);
  });
});

describe("society board & multi-admin RPC", () => {
  it("scopes board columns and cards by society membership and role", async () => {
    const colRes = await write<{ id: string }>(
      ALICE,
      "insert into public.board_columns (society_id, title, position) values ($1, 'To do', 0) returning id",
      [societyA],
    );
    const colA = colRes.rows[0].id;

    const colBRes = await write<{ id: string }>(
      BOB,
      "insert into public.board_columns (society_id, title, position) values ($1, 'Backlog', 0) returning id",
      [societyB],
    );
    const colB = colBRes.rows[0].id;

    // Committee (CARA) can create a card in society A; viewer (VIC) and outsider (BOB) cannot.
    const cardRes = await write<{ id: string }>(
      CARA,
      `insert into public.board_cards (society_id, column_id, title, priority, assignee_id, event_id, created_by)
       values ($1, $2, 'Book coach', 'high', $3, $4, $5) returning id`,
      [societyA, colA, ALICE, eventA, CARA],
    );
    const cardA = cardRes.rows[0].id;

    await expect(
      as(VIC, "insert into public.board_columns (society_id, title, position) values ($1, 'Nope', 1)", [societyA]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(VIC, "insert into public.board_cards (society_id, column_id, title, created_by) values ($1, $2, 'Nope', $3)", [societyA, colA, VIC]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(BOB, "insert into public.board_cards (society_id, column_id, title, created_by) values ($1, $2, 'Sneak', $3)", [societyA, colA, BOB]),
    ).rejects.toThrow(/row-level security/);

    // Same-society trigger blocks cross-society column, event, or assignee references.
    await expect(
      as(ALICE, "insert into public.board_cards (society_id, column_id, title, created_by) values ($1, $2, 'Cross col', $3)", [societyA, colB, ALICE]),
    ).rejects.toThrow(/same society/);
    await expect(
      as(ALICE, "insert into public.board_cards (society_id, column_id, title, event_id, created_by) values ($1, $2, 'Cross ev', $3, $4)", [societyA, colA, eventB, ALICE]),
    ).rejects.toThrow(/same society/);
    await expect(
      as(ALICE, "insert into public.board_cards (society_id, column_id, title, assignee_id, created_by) values ($1, $2, 'Cross user', $3, $4)", [societyA, colA, BOB, ALICE]),
    ).rejects.toThrow(/same society/);

    // Reads are isolated: VIC and ALICE see society A's card, BOB sees 0 cards, anon is denied.
    expect(await count(ALICE, "board_cards")).toBe(1);
    expect(await count(VIC, "board_cards")).toBe(1);
    expect(await count(BOB, "board_cards")).toBe(0);
    await expect(count("anon", "board_cards")).rejects.toThrow(/permission denied/);

    // Cleanup
    await write(ALICE, "delete from public.board_cards where id = $1", [cardA]);
    await write(ALICE, "delete from public.board_columns where id = $1", [colA]);
    await write(BOB, "delete from public.board_columns where id = $1", [colB]);
  });

  it("lets only society admins add another existing user directly as admin", async () => {
    await expect(
      as(CARA, "select public.add_society_member_by_email($1, 'dan@example.test', 'owner')", [societyA]),
    ).rejects.toThrow(/Only society admins/);

    const added = await write<{ id: string | null }>(
      ALICE,
      "select public.add_society_member_by_email($1, 'DAN@example.test', 'owner') as id",
      [societyA],
    );
    expect(added.rows[0].id).toBe(DAN);

    // Both ALICE and DAN are now admins (owners) of society A.
    const owners = await as<{ user_id: string }>(
      "service",
      "select user_id from public.society_members where society_id = $1 and role = 'owner' order by user_id",
      [societyA],
    );
    expect(owners.rows.map((r) => r.user_id)).toEqual([ALICE, DAN]);

    // Unknown email returns null rather than erroring.
    const missing = await as<{ id: string | null }>(
      ALICE,
      "select public.add_society_member_by_email($1, 'nobody@example.test', 'owner') as id",
      [societyA],
    );
    expect(missing.rows[0].id).toBeNull();

    // Authenticated users cannot update attendance_club_id directly via client JWT; only verified server paths may.
    const clubUuid = "11111111-1111-4111-8111-111111111111";
    await expect(
      as(DAN, "update public.societies set attendance_club_id = $1 where id = $2", [clubUuid, societyA]),
    ).rejects.toThrow(/permission denied/);
    await write("service", "update public.societies set attendance_club_id = $1 where id = $2", [clubUuid, societyA]);
    await write("service", "update public.societies set attendance_club_id = null where id = $1", [societyA]);
    await write(ALICE, "delete from public.society_members where society_id = $1 and user_id = $2", [societyA, DAN]);
  });
});
