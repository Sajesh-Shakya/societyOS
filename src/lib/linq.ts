import { createHmac, timingSafeEqual } from "node:crypto";

export const LINQ_API_BASE = process.env.LINQ_API_BASE?.replace(/\/+$/, "") || "https://api.linqapp.com/api/partner/v3";

/**
 * Standard Webhooks verification (Linq docs): signed content is `${id}.${timestamp}.${rawBody}`,
 * key = base64-decoded secret after the `whsec_` prefix, signature header = space-separated `v1,<base64>`.
 */
export function verifyLinqSignature(
  secret: string,
  rawBody: string,
  headers: { get(name: string): string | null },
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sig = headers.get("webhook-signature");
  if (!id || !ts || !sig) return false;
  if (Math.abs(nowSeconds - Number(ts)) > 300) return false; // replay protection
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${rawBody}`).digest();
  return sig.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const got = Buffer.from(value, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

/** `LINQ_WEBHOOK_SECRET` may hold several comma-separated secrets so a rotation has no gap: add the new one, redeploy, retire the old one. */
export function parseSecrets(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}

/** True if the body verifies against ANY active secret. Linq also signs with every active secret and lists all signatures in one header. */
export function verifyLinqSignatureAny(
  secrets: string[],
  rawBody: string,
  headers: { get(name: string): string | null },
  nowSeconds?: number,
): boolean {
  return secrets.some((s) => verifyLinqSignature(s, rawBody, headers, nowSeconds));
}

/** A failed Linq send. `retryable` decides whether the webhook should answer 5xx (Linq retries) or 2xx (stop). */
export class LinqSendError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
    readonly retryAfterSeconds?: number,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

/** 429 and 5xx (incl. 503 sending_paused), plus timeouts/network, can succeed later. Every other 4xx is a decision about this message: retrying cannot help. */
export const isRetryableStatus = (status: number) => status === 429 || status === 408 || status >= 500;

export function parseRetryAfter(value: string | null): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.ceil(n) : undefined;
}

/** Turn a non-2xx Linq response into a LinqSendError. Logs-safe: status, request id, error code only; never the message content. */
export async function linqErrorFromResponse(label: string, res: Response): Promise<LinqSendError> {
  const body = (await res.text().catch(() => "")).slice(0, 4000);
  let code = "";
  let requestId: string | undefined;
  try {
    const j = JSON.parse(body) as { request_id?: string; trace_id?: string; error?: { code?: string | number; message?: string } };
    code = j.error?.code != null ? String(j.error.code) : "";
    requestId = j.request_id ?? j.trace_id;
  } catch {
    /* non-JSON error body */
  }
  return new LinqSendError(
    `${label} failed: HTTP ${res.status}${code ? ` code ${code}` : ""}${requestId ? ` request ${requestId}` : ""}`,
    res.status,
    isRetryableStatus(res.status),
    parseRetryAfter(res.headers.get("retry-after")),
    requestId,
  );
}

/** Network failures and timeouts are retryable too (the send may or may not have landed; the idempotency key makes a repeat safe). */
export function asSendError(label: string, err: unknown): LinqSendError {
  if (err instanceof LinqSendError) return err;
  return new LinqSendError(`${label} failed: ${err instanceof Error ? err.name : "network error"}`, 0, true);
}

/**
 * Retry ONE time on a retryable failure that gives a short Retry-After, replaying the identical request (same key, same body).
 * Longer waits are left to Linq's own webhook retry, which we trigger by answering 5xx with Retry-After.
 */
export async function sendWithOneRetry(fn: () => Promise<void>, maxWaitSeconds = 3): Promise<void> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof LinqSendError && err.retryable && err.retryAfterSeconds && err.retryAfterSeconds <= maxWaitSeconds) {
      await new Promise((r) => setTimeout(r, err.retryAfterSeconds! * 1000));
      return fn();
    }
    throw err;
  }
}

export interface LinqInbound {
  eventId: string;
  chatId: string;
  text: string;
}

/** Extract an inbound human text message from a `message.received` webhook; null for anything else. */
export function parseLinqInbound(payload: unknown): LinqInbound | null {
  const p = payload as {
    event_type?: string;
    event_id?: string;
    data?: {
      chat?: { id?: string };
      direction?: string;
      sender_handle?: { is_me?: boolean };
      parts?: Array<{ type?: string; value?: string }>;
    };
  };
  if (p?.event_type !== "message.received") return null;
  const d = p.data;
  if (!d || d.direction === "outbound" || d.sender_handle?.is_me) return null;
  const chatId = d.chat?.id;
  const text = (d.parts ?? [])
    .filter((x) => x.type === "text" && typeof x.value === "string")
    .map((x) => x.value as string)
    .join("\n")
    .trim();
  if (!chatId || !text) return null;
  return { eventId: p.event_id ?? crypto.randomUUID(), chatId, text };
}

export async function sendLinqMessage(chatId: string, text: string, idempotencyKey: string): Promise<void> {
  const apiKey = process.env.LINQ_API_KEY?.trim();
  if (!apiKey) throw new Error("LINQ_API_KEY is not set");
  let res: Response;
  try {
    res = await fetch(`${LINQ_API_BASE}/chats/${encodeURIComponent(chatId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      // Linq v3 puts idempotency_key inside the message object.
      body: JSON.stringify({ message: { parts: [{ type: "text", value: text }], idempotency_key: idempotencyKey } }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw asSendError("Linq send", err);
  }
  if (!res.ok) throw await linqErrorFromResponse("Linq send", res);
}
