/**
 * Persistence for the merch module. All access is server-side with the Supabase service-role key;
 * RLS is enabled with no public policies, so the publishable/anon key can read nothing.
 * Without SUPABASE_URL (dev, CI, previews) an in-memory store with the same constraints is used.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { merchConfig } from "../config";
import type { TableName, Tables } from "./types";

export class MerchConfigError extends Error {}
export class UniqueViolation extends Error {}
export class ImmutableViolation extends Error {}

type Where<T> = Partial<{ [K in keyof T]: T[K] }>;

export interface MerchDb {
  backend: "supabase" | "memory";
  insert<N extends TableName>(table: N, row: Tables[N]): Promise<Tables[N]>;
  find<N extends TableName>(table: N, where?: Where<Tables[N]>): Promise<Tables[N][]>;
  /** Updates rows matching `where` and returns them. Use the where clause for compare-and-set. */
  update<N extends TableName>(table: N, where: Where<Tables[N]>, patch: Partial<Tables[N]>): Promise<Tables[N][]>;
}

/** Mirrors the unique constraints and immutability triggers in the SQL migration. */
const UNIQUE: Partial<Record<TableName, string[][]>> = {
  merch_designs: [["slug"]],
  merch_design_versions: [["design_id", "version"]],
  merch_campaigns: [["slug"]],
  merch_payment_events: [["event_id"]],
  merch_supplier_links: [["token_hash"]],
  merch_payouts: [["campaign_id", "stage"]],
  merch_ledger_entries: [["order_id", "kind"]],
};
const IMMUTABLE: TableName[] = ["merch_design_versions", "merch_ledger_entries", "merch_payment_events", "merch_supplier_updates", "merch_payouts", "merch_artwork"];

type Row = Record<string, unknown>;
const matches = (row: Row, where: Row) => Object.entries(where).every(([k, v]) => row[k] === v);
const byCreated = (a: Row, b: Row) => String(a.created_at).localeCompare(String(b.created_at));

function memoryDb(): MerchDb {
  const g = globalThis as unknown as { __merchDb?: Map<string, Row[]> };
  const tables = (g.__merchDb ??= new Map<string, Row[]>());
  const rows = (t: string): Row[] => tables.get(t) ?? (tables.set(t, []), tables.get(t)!);
  return {
    backend: "memory",
    async insert(table, row) {
      const list = rows(table);
      for (const cols of UNIQUE[table] ?? []) {
        if (cols.some((c) => (row as unknown as Row)[c] == null)) continue; // SQL semantics: NULLs never collide
        if (list.some((r) => cols.every((c) => r[c] === (row as unknown as Row)[c]))) throw new UniqueViolation(`${table}: duplicate ${cols.join("+")}`);
      }
      list.push(structuredClone(row) as unknown as Row);
      return row;
    },
    async find(table, where = {}) {
      return structuredClone(rows(table).filter((r) => matches(r, where as Row)).sort(byCreated)) as never;
    },
    async update(table, where, patch) {
      if (IMMUTABLE.includes(table)) throw new ImmutableViolation(`${table} is append-only`);
      const hit = rows(table).filter((r) => matches(r, where as Row));
      for (const r of hit) Object.assign(r, structuredClone(patch));
      return structuredClone(hit) as never;
    },
  };
}

let client: SupabaseClient | null = null;

function supabaseDb(url: string, key: string): MerchDb {
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const sb = client;
  return {
    backend: "supabase",
    async insert(table, row) {
      const { error } = await sb.from(table).insert(row as unknown as Row);
      if (error?.code === "23505") throw new UniqueViolation(`${table}: ${error.message}`);
      if (error) throw new Error(`${table} insert failed: ${error.message}`);
      return row;
    },
    async find(table, where = {}) {
      // PostgREST caps a response (1000 rows by default), so read in pages until one comes back short.
      const PAGE = 1000;
      const all: Row[] = [];
      for (let from = 0; ; from += PAGE) {
        let q = sb.from(table).select("*");
        for (const [k, v] of Object.entries(where)) q = v === null ? q.is(k, null) : q.eq(k, v as string);
        const { data, error } = await q.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
        if (error) throw new Error(`${table} select failed: ${error.message}`);
        all.push(...((data ?? []) as Row[]));
        if (!data || data.length < PAGE) break;
      }
      return all as never;
    },
    async update(table, where, patch) {
      let q = sb.from(table).update(patch as Row);
      for (const [k, v] of Object.entries(where)) q = v === null ? q.is(k, null) : q.eq(k, v as string);
      const { data, error } = await q.select("*");
      if (error) throw new Error(`${table} update failed: ${error.message}`);
      return (data ?? []) as never;
    },
  };
}

export function db(): MerchDb {
  const { url, serviceKey } = merchConfig.supabase();
  if (url) {
    if (!serviceKey) throw new MerchConfigError("Merch needs SUPABASE_SECRET_KEY (server-side only) when SUPABASE_URL is set.");
    return supabaseDb(url, serviceKey);
  }
  if (!merchConfig.allowMemoryStore()) throw new MerchConfigError("Merch storage is not configured: set SUPABASE_URL and SUPABASE_SECRET_KEY.");
  return memoryDb();
}

export function supabaseAdmin(): SupabaseClient | null {
  const { url, serviceKey } = merchConfig.supabase();
  if (!url || !serviceKey) return null;
  client ??= createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export const newId = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();
