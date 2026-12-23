import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { ConfigError } from "./db/admin";
import { takeRateLimit, type RateLimit } from "./rate-limit";

const MAX_BODY_BYTES = 300_000;

export const jsonError = (status: number, error: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Shared boundary for public JSON endpoints: rate limit, body size cap, JSON parse, Zod validation,
 * and a generic 500 that never leaks internals.
 */
export async function publicJsonRoute<S extends z.ZodTypeAny>(
  req: Request,
  limit: RateLimit,
  schema: S,
  handler: (input: z.infer<S>) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    if (!(await takeRateLimit(limit, req.headers))) {
      return jsonError(429, "Too many requests. Please wait a few minutes and try again.", undefined);
    }
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return jsonError(413, "Request is too large.");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return jsonError(400, "Body must be JSON.");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, "Invalid request.", {
        fields: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    return await handler(parsed.data);
  } catch (error) {
    if (error instanceof ConfigError) return jsonError(503, "The service is not configured yet.");
    console.error(`${limit.scope} failed:`, error instanceof Error ? error.message : "unknown error");
    return jsonError(500, "Something went wrong. Please try again.");
  }
}
