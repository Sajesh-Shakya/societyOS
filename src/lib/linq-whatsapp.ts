/**
 * Linq WhatsApp Partner API adapter (https://whatsapp.messages.api.linqapp.com/v1).
 * Separate channel from the iMessage/SMS API in linq.ts: different host, `Idempotency-Key` HEADER,
 * `body` (not `value`) on text parts, opaque `customer`/`chat_id` identifiers. Signatures are the same
 * Standard Webhooks scheme, so verification is shared (verifyLinqSignatureAny).
 */
import { asSendError, linqErrorFromResponse } from "./linq";

export const WHATSAPP_API_BASE = (process.env.LINQ_WHATSAPP_API_BASE?.replace(/\/+$/, "") || "https://whatsapp.messages.api.linqapp.com/v1");

/** WhatsApp text parts are capped at 4096 chars (GET /v1/parts/text). */
export const WHATSAPP_TEXT_MAX = 4096;

export interface WhatsAppInbound {
  /** Event id: the dedupe key shared by webhooks and the event stream. */
  eventId: string;
  /** Chat id, kept as an opaque string. Replies address the chat, never a parsed phone number. */
  chatId: string;
  /** Position in the chat's event sequence. Ordering hint only; never a reason to drop an event. */
  seqFrom?: number;
  /** Text of the message, or null when the customer sent something we do not read (media, location, reaction...). */
  text: string | null;
}

/**
 * Pick out a customer message from a webhook body. Returns null for every other event kind
 * (message.sent/delivered/read/failed, chat.window.opened, template.updated, kinds added later) so the
 * caller acknowledges and ignores them: only message.received is a trigger to reply.
 */
export function parseWhatsAppInbound(payload: unknown): WhatsAppInbound | null {
  const p = payload as {
    id?: unknown;
    type?: unknown;
    data?: {
      chat_id?: unknown;
      seq_from?: unknown;
      message?: { direction?: unknown; chat_id?: unknown; parts?: Array<{ type?: unknown; body?: unknown }> };
    };
  };
  if (p?.type !== "message.received" || typeof p.id !== "string" || !p.id) return null;
  const msg = p.data?.message;
  if (!msg || msg.direction !== "inbound") return null;
  const chatId = typeof p.data?.chat_id === "string" ? p.data.chat_id : typeof msg.chat_id === "string" ? msg.chat_id : "";
  if (!chatId) return null;
  const text = (msg.parts ?? [])
    .filter((x) => x?.type === "text" && typeof x.body === "string")
    .map((x) => x.body as string)
    .join("\n")
    .trim();
  const seq = p.data?.seq_from;
  return { eventId: p.id, chatId, seqFrom: typeof seq === "number" ? seq : undefined, text: text || null };
}

/**
 * Send a text reply into an existing chat. 202 means ACCEPTED (journaled, will be delivered), not delivered.
 * Only call this in answer to an inbound message: that opens the 24h customer window, outside which free-form
 * text is refused with code 2036 (a terminal error here, surfaced as LinqSendError, retryable=false).
 */
export async function sendWhatsAppText(chatId: string, text: string, idempotencyKey: string): Promise<void> {
  const apiKey = process.env.LINQ_WHATSAPP_API_KEY?.trim();
  if (!apiKey) throw new Error("LINQ_WHATSAPP_API_KEY is not set");
  let res: Response;
  try {
    res = await fetch(`${WHATSAPP_API_BASE}/chats/${encodeURIComponent(chatId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ parts: [{ type: "text", body: text.slice(0, WHATSAPP_TEXT_MAX) }] }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw asSendError("WhatsApp send", err);
  }
  if (!res.ok) throw await linqErrorFromResponse("WhatsApp send", res);
}
