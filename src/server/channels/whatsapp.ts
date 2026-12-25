import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { MAX_QUESTION_CHARS } from "@/domain/faq";
import { answerMemberQuestion } from "../ai/faq";
import { env } from "../env";
import { takeRateLimitFor, type RateLimit } from "../rate-limit";
import { loadDemoPlan } from "../store/demo";
import { recordAiCall } from "../telemetry";

/**
 * One-to-one WhatsApp replies through Meta's official Cloud API. A member sends a plan's link and a
 * question; the answer comes from that plan, by the same route as the web FAQ. There is no bot in
 * group chats: Meta offers none for existing groups.
 */

const GRAPH = "https://graph.facebook.com/v21.0";
const SEND_TIMEOUT_MS = 8_000;

const PER_SENDER: RateLimit = { scope: "whatsapp-sender", windowSeconds: 600, max: 20 };
/** Across every sender, as the web FAQ has across every address. */
export const EVERYONE: RateLimit = { scope: "whatsapp-everyone", windowSeconds: 600, max: 600 };
/** Meta delivers a message again when a reply is slow; each message id is answered once a day at most. */
const ONCE: RateLimit = { scope: "whatsapp-message", windowSeconds: 86_400, max: 1 };

export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  verifyToken: string;
  appSecret: string;
}

/** Null until all four values are set, so a half-configured bot never answers. */
export function whatsAppConfig(): WhatsAppConfig | null {
  const config = {
    token: env("WHATSAPP_ACCESS_TOKEN"),
    phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID"),
    verifyToken: env("WHATSAPP_VERIFY_TOKEN"),
    appSecret: env("WHATSAPP_APP_SECRET"),
  };
  return Object.values(config).every(Boolean) ? config : null;
}

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Meta's one-off check when the webhook address is saved: echo the challenge if the token is ours. */
export function verifyChallenge(params: URLSearchParams, config: WhatsAppConfig): string | null {
  const challenge = params.get("hub.challenge") ?? "";
  const ok = params.get("hub.mode") === "subscribe" && same(params.get("hub.verify_token") ?? "", config.verifyToken);
  return ok && /^[\w-]{1,200}$/.test(challenge) ? challenge : null;
}

/** `X-Hub-Signature-256` is an HMAC of the exact bytes sent, keyed with the app secret. */
export function signatureMatches(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  return same(header.slice(7), createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"));
}

export interface InboundMessage {
  id: string;
  from: string;
  /** Null for anything that is not plain text (a photo, a voice note, a reaction). */
  text: string | null;
}

const payloadSchema = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            messages: z
              .array(
                z.object({
                  id: z.string().min(1).max(300),
                  from: z.string().regex(/^\d{5,20}$/),
                  type: z.string(),
                  text: z.object({ body: z.string().max(8_000) }).optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
});

/** Messages sent to our own number. Delivery receipts and other numbers' traffic are dropped. */
export function inboundMessages(body: unknown, phoneNumberId: string): InboundMessage[] {
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) return [];
  return parsed.data.entry
    .flatMap((e) => e.changes)
    .filter((c) => c.field === "messages" && c.value.metadata?.phone_number_id === phoneNumberId)
    .flatMap((c) => c.value.messages ?? [])
    .map((m) => ({ id: m.id, from: m.from, text: m.type === "text" ? (m.text?.body ?? null) : null }));
}

const PLAN_LINK = /(?:https?:\/\/\S*?\/plan\/)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\S*/i;

export const HOW_TO_ASK =
  "Hi, this is Society OS. Send the link to an event plan followed by your question, for example:\nhttps://…/plan/1234… What time does it start?\nI can only read text, and I answer from that plan alone.";
export const PLAN_NOT_FOUND = "I couldn't find that plan. Check the link is complete and send it again with your question.";
export const SLOW_DOWN = "That's a lot of questions in a short time. Please try again in a few minutes.";

/** The reply to one message. The message is untrusted: only a plan id and a length-capped question leave it. */
export async function replyTo(text: string | null): Promise<string> {
  const match = text ? PLAN_LINK.exec(text) : null;
  if (!text || !match) return HOW_TO_ASK;
  const plan = await loadDemoPlan(match[1].toLowerCase());
  if (!plan) return PLAN_NOT_FOUND;
  const question = text.replace(match[0], " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUESTION_CHARS);
  if (question.length < 2) return `I have the plan for ${plan.content.facts.title}. Send the link again with your question in the same message: I don't keep track of earlier messages.`;
  const { answer, telemetry } = await answerMemberQuestion(plan.content, question);
  await recordAiCall("faq", telemetry);
  return answer;
}

export type Send = (to: string, body: string, config: WhatsAppConfig) => Promise<boolean>;

/** Sends one text reply. Free inside the 24 hours after the member's own message. */
export const sendText: Send = async (to, body, config) => {
  try {
    const res = await fetch(`${GRAPH}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: body.slice(0, 4000) } }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
};

async function answer(message: InboundMessage, config: WhatsAppConfig, send: Send): Promise<boolean> {
  try {
    if (!(await takeRateLimitFor(ONCE, message.id))) return false;
    // One past the limit gets a single "slow down"; after that, silence.
    const allowed = await takeRateLimitFor(PER_SENDER, message.from);
    if (!allowed && !(await takeRateLimitFor({ ...ONCE, scope: "whatsapp-slow", windowSeconds: 600 }, message.from))) return false;
    if (!allowed) return await send(message.from, SLOW_DOWN, config);
    // Past the ceiling for all senders together nothing is answered, so many numbers cannot run up model calls.
    if (!(await takeRateLimitFor(EVERYONE, "everyone"))) return false;
    return await send(message.from, await replyTo(message.text), config);
  } catch {
    console.error("whatsapp: could not answer a message");
    return false;
  }
}

/**
 * Answers each new message once. Returns how many replies were sent; never throws for one bad message.
 * Messages in one call are answered side by side, so a batch finishes inside the route's time limit.
 */
export async function handleInbound(body: unknown, config: WhatsAppConfig, send: Send = sendText): Promise<number> {
  const sent = await Promise.all(inboundMessages(body, config.phoneNumberId).map((message) => answer(message, config, send)));
  return sent.filter(Boolean).length;
}
