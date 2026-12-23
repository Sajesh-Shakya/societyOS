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

/** IPv6 clients control a whole /64, so they are counted by prefix. */
function bucket(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail = ""] = address.toLowerCase().split("::");
  const groups = head.split(":").filter(Boolean);
  const rest = tail.split(":").filter(Boolean);
  const missing = 8 - groups.length - rest.length;
  return [...groups, ...Array(Math.max(missing, 0)).fill("0"), ...rest].slice(0, 4).join(":");
}

/**
 * Client address as reported by the hosting proxy. Only ever used hashed.
 * Vercel overwrites `x-real-ip`. Elsewhere only the last `x-forwarded-for` hop was written by our own
 * proxy; earlier entries are whatever the client sent, so they cannot pick the bucket.
 */
export function clientAddress(headers: Headers): string {
  const realIp = env("VERCEL") ? headers.get("x-real-ip")?.trim() : "";
  const address = realIp || headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  return bucket(address);
}

/** Ceiling across all clients per scope, as a multiple of the per-client limit, so rotating addresses cannot run up unbounded AI calls. */
const GLOBAL_FACTOR = 50;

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
  if (store.size > 5000) {
    for (const old of store.keys()) if (!old.endsWith(`:${window}`)) store.delete(old);
    if (store.size > 5000) store.clear();
  }
  const slot = `${key}:${window}`;
  const count = (store.get(slot) ?? 0) + 1;
  store.set(slot, count);
  return count <= limit.max;
}

/**
 * True when the request may proceed. In production the counter lives in Postgres so it holds across
 * serverless instances; if that call fails we deny the request rather than run unmetered.
 */
export async function takeRateLimit(limit: RateLimit, headers: Headers): Promise<boolean> {
  const everyone = { ...limit, max: limit.max * GLOBAL_FACTOR };
  return (await take(rateLimitKey(limit.scope, clientAddress(headers)), limit)) && (await take(rateLimitKey(limit.scope, "everyone"), everyone));
}

/** As `takeRateLimit`, for a subject other than the client address (e.g. a signed-in user id). */
export const takeRateLimitFor = (limit: RateLimit, subject: string): Promise<boolean> =>
  take(rateLimitKey(limit.scope, subject), limit);

async function take(key: string, limit: RateLimit): Promise<boolean> {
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
