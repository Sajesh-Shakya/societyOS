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
  const res = await fetch(`${LINQ_API_BASE}/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    // Linq v3 puts idempotency_key inside the message object.
    body: JSON.stringify({ message: { parts: [{ type: "text", value: text }], idempotency_key: idempotencyKey } }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Linq send failed: HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
}
