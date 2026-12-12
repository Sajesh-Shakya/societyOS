import { NextResponse } from "next/server";
import { z } from "zod";
import { answerMemberQuestion } from "@/lib/faq-bot";
import { LlmConfigError, LlmTimeoutError } from "@/lib/llm";
import { parseLinqInbound, sendLinqMessage, verifyLinqSignature } from "@/lib/linq";
import { loadPlan, StoreConfigError } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 30;

const simulatorSchema = z.object({
  planId: z.string().uuid(),
  question: z.string().trim().min(1).max(500),
});

/**
 * Two callers share this endpoint:
 *  1. Linq `message.received` webhooks (signature-verified when LINQ_WEBHOOK_SECRET is set).
 *     Real iMessage senders have no plan id, so they are served the plan pinned in LINQ_DEFAULT_PLAN_ID.
 *     Fails closed if it is unset: plans are publicly creatable, so "latest plan" would let anyone
 *     choose what the bot tells real members.
 *  2. The in-app simulator: { planId, question }.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }

  const sim = simulatorSchema.safeParse(payload);
  const linq = sim.success ? null : parseLinqInbound(payload);

  if (!sim.success && !linq) {
    // A well-formed Linq event we don't act on (delivery receipts, our own sends): acknowledge so Linq won't retry.
    if ((payload as { event_type?: string })?.event_type) return NextResponse.json({ ok: true, ignored: true });
    return NextResponse.json({ error: "Expected { planId, question } or a Linq message.received event" }, { status: 400 });
  }

  if (linq) {
    const secret = process.env.LINQ_WEBHOOK_SECRET?.trim();
    if (secret) {
      if (!verifyLinqSignature(secret, raw, req.headers)) {
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }
    } else if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "LINQ_WEBHOOK_SECRET is not configured" }, { status: 503 });
    }
  }

  try {
    let planId: string | undefined;
    if (sim.success) {
      planId = sim.data.planId;
    } else {
      planId = process.env.LINQ_DEFAULT_PLAN_ID?.trim();
      if (!planId) {
        return NextResponse.json({ error: "LINQ_DEFAULT_PLAN_ID is not configured" }, { status: 503 });
      }
    }
    const question = sim.success ? sim.data.question : linq!.text;
    const bundle = planId ? await loadPlan(planId) : null;
    if (!bundle) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    const { answer, telemetry } = await answerMemberQuestion(bundle, question);

    let sent = false;
    if (linq && process.env.LINQ_API_KEY?.trim()) {
      await sendLinqMessage(linq.chatId, answer, `soa-${linq.eventId}`);
      sent = true;
    }
    return NextResponse.json({ answer, telemetry, sent });
  } catch (err) {
    if (err instanceof LlmConfigError || err instanceof StoreConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof LlmTimeoutError) return NextResponse.json({ error: err.message }, { status: 504 });
    console.error("linq webhook failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not answer right now" }, { status: 502 });
  }
}
