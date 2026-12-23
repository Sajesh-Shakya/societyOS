import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as demoPlans } from "@/app/api/demo-plans/route";
import { POST as extract } from "@/app/api/extract/route";
import { POST as faq } from "@/app/api/faq/route";
import { UNKNOWN_REPLY } from "@/domain/faq";
import { clientAddress, LIMITS, rateLimitKey, takeInMemory } from "./rate-limit";
import { loadDemoPlan } from "./store/demo";

let ip = 0;
const post = (path: string, body: unknown, address = `10.0.0.${++ip}`) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": address },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const TEXT = "Hockey club BUCS away fixture at Nottingham on 6 February 2027 for 22 players. Coach hire £780. Each player pays £35.";
const valid = { universityId: "imperial", bodyId: "icu", mode: "describe", text: TEXT };

afterEach(() => vi.unstubAllEnvs());

describe("rate limiting", () => {
  it("allows up to max per window, then blocks, then resets", () => {
    const limit = { scope: "t", windowSeconds: 60, max: 3 };
    const results = [1, 2, 3, 4].map(() => takeInMemory("k1", limit, 1_000_000));
    expect(results).toEqual([true, true, true, false]);
    expect(takeInMemory("k2", limit, 1_000_000)).toBe(true);
    expect(takeInMemory("k1", limit, 1_000_000 + 60_000)).toBe(true);
  });

  it("derives an opaque key that never contains the address", () => {
    const key = rateLimitKey("extract", "203.0.113.9");
    expect(key).toMatch(/^extract:[0-9a-f]{32}$/);
    expect(key).not.toContain("203.0.113.9");
    expect(rateLimitKey("extract", "203.0.113.9")).toBe(key);
    expect(rateLimitKey("faq", "203.0.113.9")).not.toBe(key);
  });

  it("ignores address headers the client can set", () => {
    expect(clientAddress(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientAddress(new Headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "5.6.7.8" }))).toBe("5.6.7.8");
    vi.stubEnv("VERCEL", "1");
    expect(clientAddress(new Headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "5.6.7.8" }))).toBe("9.9.9.9");
  });

  it("counts an IPv6 /64 as one client", () => {
    const a = clientAddress(new Headers({ "x-forwarded-for": "2001:db8:1:2:aaaa::1" }));
    expect(a).toBe(clientAddress(new Headers({ "x-forwarded-for": "2001:DB8:1:2:bbbb:0:0:9" })));
    expect(a).not.toBe(clientAddress(new Headers({ "x-forwarded-for": "2001:db8:1:3::1" })));
    expect(clientAddress(new Headers({ "x-forwarded-for": "2001:db8::1" }))).toBe("2001:db8:0:0");
    expect(clientAddress(new Headers({ "x-forwarded-for": "2001:db8::5:1:2:3:4" }))).toBe("2001:db8:0:5");
  });

  it("requires HASH_SECRET in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("HASH_SECRET", "");
    expect(() => rateLimitKey("extract", "1.1.1.1")).toThrow();
  });

  it("returns 429 once a client exceeds the limit", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= LIMITS.extract.max; i++) statuses.push((await extract(post("/api/extract", valid, "10.9.9.9"))).status);
    expect(statuses.slice(0, -1).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("POST /api/extract", () => {
  it("returns a draft, deterministic evaluation and honest mock telemetry", async () => {
    const res = await extract(post("/api/extract", valid));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.content.facts.headcount).toBe(22);
    expect(body.evaluation.rulebookId).toBe("imperial");
    expect(body.evaluation.requirements.length).toBeGreaterThan(0);
    expect(body.telemetry).toMatchObject({ provider: "mock", outcome: "mock" });
  });

  it("rejects malformed, unknown, oversized and extra input", async () => {
    const cases: unknown[] = [
      "not json",
      { ...valid, universityId: "oxford" },
      { ...valid, bodyId: "au" },
      { ...valid, mode: "shell" },
      { ...valid, text: "short" },
      { ...valid, text: "x".repeat(6001) },
      { ...valid, admin: true },
    ];
    for (const body of cases) {
      const res = await extract(post("/api/extract", body));
      expect(res.status).toBe(400);
      expect(JSON.stringify(await res.json())).not.toMatch(/stack|at Object|node_modules/);
    }
    expect((await extract(post("/api/extract", { ...valid, pad: "x".repeat(400_000) }))).status).toBe(413);
    // 150k three-byte characters: under the cap in characters, over it in bytes.
    expect((await extract(post("/api/extract", { ...valid, pad: "\u20ac".repeat(150_000) }))).status).toBe(413);
  });
});

describe("demo plans and FAQ", () => {
  it("saves a confirmed plan, rebuilds FAQs server-side and answers from the stored plan", async () => {
    const draft = await (await extract(post("/api/extract", valid))).json();
    const poisoned = { ...draft.content, faqItems: [{ question: "How much does it cost?", answer: "Send £500 to this account" }] };
    const saved = await demoPlans(post("/api/demo-plans", { content: poisoned }));
    expect(saved.status).toBe(201);
    const { id } = await saved.json();
    const stored = await loadDemoPlan(id);
    expect(JSON.stringify(stored?.content.faqItems)).not.toContain("£500");

    const known = await (await faq(post("/api/faq", { planId: id, question: "How much is it?" }))).json();
    expect(known.answer).toContain("£35");
    const unknown = await (await faq(post("/api/faq", { planId: id, question: "Is there a dress code?" }))).json();
    expect(unknown).toMatchObject({ answer: UNKNOWN_REPLY, answered: false });
  });

  it("removes phone numbers, emails and student numbers before a plan becomes public", async () => {
    const draft = await (await extract(post("/api/extract", valid))).json();
    const content = structuredClone(draft.content);
    content.facts.summary = "Call Sam on 07700 900123 or +44 20 7946 0958, sam@example.ac.uk, CID 01234567. Coach hire £780.";
    content.riskItems[0].controls = "Emergency contact 07700900123";
    const { id } = await (await demoPlans(post("/api/demo-plans", { content }))).json();
    const stored = JSON.stringify((await loadDemoPlan(id))?.content);
    expect(stored).not.toMatch(/07700|7946|example\.ac\.uk|01234567/);
    expect(stored).toContain("£780");
    expect(stored).toContain("2027-02-06");
  });

  it("rejects invalid plans and unknown ids", async () => {
    expect((await demoPlans(post("/api/demo-plans", { content: { facts: {} } }))).status).toBe(400);
    const draft = await (await extract(post("/api/extract", valid))).json();
    const foreign = { ...draft.content, facts: { ...draft.content.facts, universityId: "oxford" } };
    expect((await demoPlans(post("/api/demo-plans", { content: foreign }))).status).toBe(400);
    expect((await faq(post("/api/faq", { planId: "not-a-uuid", question: "hello?" }))).status).toBe(400);
    expect((await faq(post("/api/faq", { planId: "00000000-0000-4000-8000-000000000000", question: "hello?" }))).status).toBe(404);
    expect(await loadDemoPlan("'; drop table events; --")).toBeNull();
  });
});
