import { NextResponse } from "next/server";
import { answerMemberQuestion } from "@/lib/faq-bot";
import { LlmConfigError, LlmTimeoutError } from "@/lib/llm";
import { LinqSendError, parseSecrets, sendWithOneRetry, verifyLinqSignatureAny } from "@/lib/linq";
import { parseWhatsAppInbound, sendWhatsAppText } from "@/lib/linq-whatsapp";
import { claimWebhookEvent, loadPlan, releaseWebhookEvent, StoreConfigError } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 30;

const NON_TEXT_REPLY = "I can only read text messages. Ask me about the event (date, cost, what to bring) and I'll answer.";

/**
 * Linq WhatsApp `message.received` webhook. Order matters:
 *  1. Verify the signature over the RAW body (any active secret, so rotation has no gap) before trusting anything.
 *  2. Acknowledge every other event kind (sent/delivered/read/failed/window/template/future kinds) with 200.
 *  3. Claim the event id so a redelivery is never answered twice.
 *  4. Answer and send. Terminal Linq refusals are acknowledged (retrying cannot help); 429/5xx/timeouts release the
 *     claim and answer 503 (+Retry-After) so Linq redelivers the same event.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const secrets = parseSecrets(process.env.LINQ_WHATSAPP_WEBHOOK_SECRET);
  if (secrets.length === 0) return NextResponse.json({ error: "LINQ_WHATSAPP_WEBHOOK_SECRET is not configured" }, { status: 503 });
  if (!verifyLinqSignatureAny(secrets, raw, req.headers)) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }

  const inbound = parseWhatsAppInbound(payload);
  if (!inbound) return NextResponse.json({ ok: true, ignored: true });

  const planId = process.env.LINQ_DEFAULT_PLAN_ID?.trim();
  if (!planId) return NextResponse.json({ error: "LINQ_DEFAULT_PLAN_ID is not configured" }, { status: 503 });
  if (!process.env.LINQ_WHATSAPP_API_KEY?.trim()) return NextResponse.json({ error: "LINQ_WHATSAPP_API_KEY is not configured" }, { status: 503 });

  let claimed = false;
  try {
    claimed = await claimWebhookEvent("whatsapp", inbound.eventId);
    if (!claimed) return NextResponse.json({ ok: true, duplicate: true });

    let answer = NON_TEXT_REPLY;
    if (inbound.text) {
      const bundle = await loadPlan(planId);
      if (!bundle) {
        await releaseWebhookEvent("whatsapp", inbound.eventId);
        return NextResponse.json({ error: "Plan not found" }, { status: 404 });
      }
      answer = (await answerMemberQuestion(bundle, inbound.text.slice(0, 500))).answer;
    }

    // Same key + same body on the one in-process retry; Linq replays the first response for a repeated key.
    await sendWithOneRetry(() => sendWhatsAppText(inbound.chatId, answer, `soa-wa-${inbound.eventId}`));
    return NextResponse.json({ ok: true, sent: true });
  } catch (err) {
    if (err instanceof LinqSendError && !err.retryable) {
      // Terminal for this message (e.g. outside the 24h window 2036, bad chat, auth). Keep the claim; tell Linq to stop.
      console.error("whatsapp reply refused:", err.message);
      return NextResponse.json({ ok: true, sent: false, reason: "terminal_send_error" });
    }
    if (claimed) await releaseWebhookEvent("whatsapp", inbound.eventId).catch(() => undefined);
    const headers: Record<string, string> = {};
    if (err instanceof LinqSendError && err.retryAfterSeconds) headers["Retry-After"] = String(err.retryAfterSeconds);
    if (err instanceof LlmConfigError || err instanceof StoreConfigError) return NextResponse.json({ error: err.message }, { status: 503 });
    if (err instanceof LlmTimeoutError) return NextResponse.json({ error: err.message }, { status: 503, headers });
    console.error("whatsapp webhook failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not answer right now" }, { status: 503, headers });
  }
}
