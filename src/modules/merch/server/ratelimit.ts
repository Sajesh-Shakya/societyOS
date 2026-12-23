/**
 * Fixed-window in-memory rate limiter for public write routes. Per-instance only: on serverless
 * it limits bursts per warm instance. Swap for Upstash/Redis behind this function for hard limits.
 */
import { headers } from "next/headers";

const g = globalThis as unknown as { __merchRate?: Map<string, { count: number; resetAt: number }> };
const buckets = () => (g.__merchRate ??= new Map());

export function hit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterSec: number } {
  const map = buckets();
  if (map.size > 5000) for (const [k, b] of map) if (b.resetAt <= now) map.delete(k);
  const b = map.get(key);
  if (!b || b.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
  b.count += 1;
  return { ok: b.count <= limit, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
}

export class RateLimitError extends Error {
  constructor(public retryAfterSec: number) {
    super(`Too many requests. Try again in ${retryAfterSec}s.`);
  }
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

/** Throws RateLimitError when the caller exceeds `limit` calls per window for this route. */
export async function rateLimit(route: string, limit: number, windowMs = 60_000): Promise<void> {
  const res = hit(`${route}:${await clientIp()}`, limit, windowMs);
  if (!res.ok) throw new RateLimitError(res.retryAfterSec);
}
