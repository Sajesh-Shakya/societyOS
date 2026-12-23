import "server-only";
import { createHmac } from "node:crypto";
import { adminClient } from "./db/admin";
import { env, isProduction } from "./env";

export interface RateLimit {
  scope: string;
  windowSeconds: number;
  max: number;
}

export const LIMITS = {
  extract: { scope: "extract", windowSeconds: 600, max: 12 },
  demoPlan: { scope: "demo-plan", windowSeconds: 600, max: 12 },
  faq: { scope: "faq", windowSeconds: 600, max: 40 },
  signIn: { scope: "sign-in", windowSeconds: 600, max: 5 },
  invite: { scope: "invite", windowSeconds: 3600, max: 20 },
} as const satisfies Record<string, RateLimit>;

/** Client address as reported by the hosting proxy. Only ever used hashed. */
export function clientAddress(headers: Headers): string {
  return headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Opaque key: the raw IP address is never stored or logged. */
export function rateLimitKey(scope: string, subject: string): string {
  const secret = env("HASH_SECRET") || (isProduction() ? "" : "dev-only-hash-secret");
  if (!secret) throw new Error("HASH_SECRET is not configured.");
  return `${scope}:${createHmac("sha256", secret).update(`${scope}:${subject}`).digest("hex").slice(0, 32)}`;
}

const g = globalThis as unknown as { __rateMemory?: Map<string, number> };

/** Fixed-window counter for local development and tests. Same semantics as take_rate_limit(). */
export function takeInMemory(key: string, limit: RateLimit, nowMs: number): boolean {
  const store = (g.__rateMemory ??= new Map());
  const window = Math.floor(nowMs / 1000 / limit.windowSeconds);
  if (store.size > 5000) store.clear();
  const slot = `${key}:${window}`;
  const count = (store.get(slot) ?? 0) + 1;
  store.set(slot, count);
  return count <= limit.max;
}

/**
 * True when the request may proceed. In production the counter lives in Postgres so it holds across
 * serverless instances; if that call fails we deny the request rather than run unmetered.
 */
export const takeRateLimit = (limit: RateLimit, headers: Headers): Promise<boolean> =>
  takeRateLimitFor(limit, clientAddress(headers));

/** As `takeRateLimit`, for a subject other than the client address (e.g. a signed-in user id). */
export async function takeRateLimitFor(limit: RateLimit, subject: string): Promise<boolean> {
  const key = rateLimitKey(limit.scope, subject);
  const db = adminClient();
  if (!db) return takeInMemory(key, limit, Date.now());
  const { data, error } = await db.rpc("take_rate_limit", {
    p_key: key,
    p_window_seconds: limit.windowSeconds,
    p_max: limit.max,
  });
  if (error) {
    console.error("rate limit check failed:", error.code);
    return false;
  }
  return data === true;
}
