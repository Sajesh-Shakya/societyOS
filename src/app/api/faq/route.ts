import { NextResponse } from "next/server";
import { answerMemberQuestion } from "@/server/ai/faq";
import { jsonError, publicJsonRoute } from "@/server/http";
import { LIMITS } from "@/server/rate-limit";
import { faqRequestSchema } from "@/server/schemas";
import { loadDemoPlan } from "@/server/store/demo";
import { recordAiCall } from "@/server/telemetry";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Grounded member FAQ for a public demo plan. Answers come from the stored plan, not the request. */
export async function POST(req: Request) {
  return publicJsonRoute(req, LIMITS.faq, faqRequestSchema, async ({ planId, question }) => {
    const plan = await loadDemoPlan(planId);
    if (!plan) return jsonError(404, "Plan not found.");
    const { answer, answered, telemetry } = await answerMemberQuestion(plan.content, question);
    await recordAiCall("faq", telemetry);
    return NextResponse.json({ answer, answered, telemetry }, { headers: { "Cache-Control": "no-store" } });
  });
}
