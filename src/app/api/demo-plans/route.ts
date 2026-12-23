import { NextResponse } from "next/server";
import { normaliseFacts } from "@/domain/extraction";
import { generateFaqs } from "@/domain/faq";
import { redactPlan } from "@/domain/redact";
import { publicJsonRoute } from "@/server/http";
import { LIMITS } from "@/server/rate-limit";
import { demoPlanRequestSchema } from "@/server/schemas";
import { saveDemoPlan } from "@/server/store/demo";

export const runtime = "nodejs";

/** Saves a confirmed sandbox plan as a public demo and returns its permalink id. */
export async function POST(req: Request) {
  return publicJsonRoute(req, LIMITS.demoPlan, demoPlanRequestSchema, async ({ content }) => {
    const facts = normaliseFacts(content.facts);
    // FAQs are rebuilt from the confirmed facts so a public page never carries client-written answers.
    const confirmed = redactPlan({ ...content, facts, faqItems: [] });
    const plan = await saveDemoPlan({ ...confirmed, faqItems: generateFaqs(confirmed) });
    return NextResponse.json({ id: plan.id }, { status: 201, headers: { "Cache-Control": "no-store" } });
  });
}
