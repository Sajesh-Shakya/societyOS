/** Shared plumbing for /api/merch route handlers: JSON parsing, error mapping, admin guard. */
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { adapters } from "../adapters";
import { PaymentsConfigError, WebhookSignatureError } from "../adapters/payments";
import { DesignConfigError } from "../domain/schema";
import { ArtworkError } from "./artwork";
import { CampaignError } from "./campaigns";
import { RateLimitError } from "./ratelimit";
import { SupplierError } from "./supplier";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Reads the body as a stream and stops at the cap, so an oversized request is never buffered whole. */
export async function readCapped(req: Request, maxBytes: number): Promise<Uint8Array> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new HttpError(413, "Request too large");
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new HttpError(413, "Request too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export async function readJson(req: Request, maxBytes = 64_000): Promise<unknown> {
  const bytes = await readCapped(req, maxBytes);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}

export async function requireAdmin(): Promise<void> {
  if (!(await adapters().auth.getAdmin())) throw new HttpError(401, "Admin sign-in required");
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof RateLimitError) return NextResponse.json({ error: e.message }, { status: 429, headers: { "Retry-After": String(e.retryAfterSec) } });
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  if (e instanceof ZodError) return json({ error: e.issues[0]?.message ?? "Invalid input", issues: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, 400);
  if (e instanceof DesignConfigError) return json({ error: e.message, issues: e.issues }, 400);
  if (e instanceof ArtworkError || e instanceof CampaignError || e instanceof SupplierError) return json({ error: e.message }, 400);
  if (e instanceof WebhookSignatureError) return json({ error: "Invalid signature" }, 400);
  if (e instanceof PaymentsConfigError) return json({ error: e.message }, 503);
  console.warn("[merch] unhandled route error:", e instanceof Error ? e.message : e);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

/** Wraps a handler so every thrown error becomes a safe JSON response. */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Untrusted bytes (artwork, exports) are always sent as downloads that cannot execute in our origin. */
export function download(bytes: Uint8Array | string, mime: string, filename: string, disposition: "attachment" | "inline" = "attachment"): Response {
  const body = typeof bytes === "string" ? bytes : new Blob([bytes as BlobPart]);
  return new Response(body, {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `${disposition}; filename="${filename.replace(/[^\w.\- ]/g, "_")}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
