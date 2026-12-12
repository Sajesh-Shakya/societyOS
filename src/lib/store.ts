/**
 * Plan persistence.
 *  - Reads use the publishable key, so RLS applies (public SELECT where is_demo = true).
 *  - Writes use the secret key, server-side only. There are deliberately NO public INSERT/UPDATE
 *    policies, so nobody holding the publishable key can add or alter rows (e.g. poison event_faqs).
 * Without SUPABASE_URL, non-production runs fall back to an in-memory store for local dev and tests.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PlanBundle } from "./types";

export class StoreConfigError extends Error {}

const env = (name: string, legacy?: string) => (process.env[name] ?? (legacy ? process.env[legacy] : "") ?? "").trim();

let reader: SupabaseClient | null = null;
let writer: SupabaseClient | null = null;

function supabaseReader(): SupabaseClient | null {
  const url = env("SUPABASE_URL");
  if (!url) return null;
  const key = env("SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
  if (!key) throw new StoreConfigError("Supabase reads need SUPABASE_PUBLISHABLE_KEY.");
  reader ??= createClient(url, key, { auth: { persistSession: false } });
  return reader;
}

function supabaseWriter(): SupabaseClient | null {
  const url = env("SUPABASE_URL");
  if (!url) return null;
  const key = env("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new StoreConfigError("Supabase writes need SUPABASE_SECRET_KEY (server-side only).");
  writer ??= createClient(url, key, { auth: { persistSession: false } });
  return writer;
}

const g = globalThis as unknown as { __planMemory?: Map<string, PlanBundle> };
const memory = () => (g.__planMemory ??= new Map<string, PlanBundle>());

function backendOrMemory<T extends SupabaseClient | null>(get: () => T): T {
  const sb = get();
  if (!sb && process.env.NODE_ENV === "production") {
    throw new StoreConfigError("Supabase is not configured: set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.");
  }
  return sb;
}

export function storeBackend(): "supabase" | "memory" {
  return env("SUPABASE_URL") ? "supabase" : "memory";
}

export async function savePlan(bundle: PlanBundle): Promise<void> {
  const sb = backendOrMemory(supabaseWriter);
  if (!sb) {
    memory().set(bundle.plan.id, structuredClone(bundle));
    return;
  }
  const planId = bundle.plan.id;
  const { error: planErr } = await sb.from("event_plans").insert({ ...bundle.plan, is_demo: true });
  if (planErr) throw new Error(`Supabase event_plans insert failed: ${planErr.message}`);

  const withPlan = <T extends object>(rows: T[]) =>
    rows.map(({ ...r }) => {
      delete (r as { id?: string }).id;
      return { ...r, plan_id: planId, is_demo: true };
    });
  const results = await Promise.all([
    sb.from("risk_items").insert(withPlan(bundle.riskItems)),
    sb.from("budget_items").insert(withPlan(bundle.budgetItems)),
    sb.from("event_faqs").insert(withPlan(bundle.faqs)),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(`Supabase child insert failed: ${failed.error.message}`);
}

export async function loadPlan(id: string): Promise<PlanBundle | null> {
  const sb = backendOrMemory(supabaseReader);
  if (!sb) return structuredClone(memory().get(id) ?? null);
  const { data: plan, error } = await sb.from("event_plans").select("*").eq("id", id).eq("is_demo", true).maybeSingle();
  if (error) throw new Error(`Supabase event_plans select failed: ${error.message}`);
  if (!plan) return null;
  const [risks, budget, faqs] = await Promise.all([
    sb.from("risk_items").select("*").eq("plan_id", id).eq("is_demo", true),
    sb.from("budget_items").select("*").eq("plan_id", id).eq("is_demo", true),
    sb.from("event_faqs").select("*").eq("plan_id", id).eq("is_demo", true),
  ]);
  return {
    plan: { ...plan, estimated_spend_gbp: Number(plan.estimated_spend_gbp) } as PlanBundle["plan"],
    riskItems: risks.data ?? [],
    budgetItems: (budget.data ?? []).map((b) => ({ ...b, amount_gbp: Number(b.amount_gbp) })),
    faqs: faqs.data ?? [],
  };
}

/**
 * Claim a webhook event id so a redelivery is not answered twice. Returns false if it was already claimed.
 * Release it again if the work failed in a way Linq should retry.
 */
const claimed = () => ((globalThis as unknown as { __claimed?: Set<string> }).__claimed ??= new Set<string>());

export async function claimWebhookEvent(channel: "whatsapp" | "imessage", eventId: string): Promise<boolean> {
  const sb = backendOrMemory(supabaseWriter);
  if (!sb) {
    const k = `${channel}:${eventId}`;
    if (claimed().has(k)) return false;
    claimed().add(k);
    return true;
  }
  const { error } = await sb.from("processed_webhook_events").insert({ event_id: `${channel}:${eventId}`, channel });
  if (!error) return true;
  if (error.code === "23505") return false; // unique violation: already handled
  throw new Error(`Supabase event claim failed: ${error.message}`);
}

export async function releaseWebhookEvent(channel: "whatsapp" | "imessage", eventId: string): Promise<void> {
  const sb = backendOrMemory(supabaseWriter);
  if (!sb) {
    claimed().delete(`${channel}:${eventId}`);
    return;
  }
  await sb.from("processed_webhook_events").delete().eq("event_id", `${channel}:${eventId}`);
}
