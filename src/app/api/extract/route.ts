import { NextResponse } from "next/server";
import { evaluate } from "@/domain/rules/evaluate";
import { extractPlan } from "@/server/ai/extract";
import { todayIso } from "@/server/env";
import { publicJsonRoute } from "@/server/http";
import { LIMITS } from "@/server/rate-limit";
import { extractRequestSchema } from "@/server/schemas";
import { recordAiCall } from "@/server/telemetry";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Text in, unsaved draft out. Nothing is stored: the user confirms the facts before saving. */
export async function POST(req: Request) {
  return publicJsonRoute(req, LIMITS.extract, extractRequestSchema, async (input) => {
    const today = todayIso();
    const { content, missing, telemetry } = await extractPlan({ ...input, today });
    await recordAiCall("extract", telemetry);
    return NextResponse.json(
      { content, missing, evaluation: evaluate(content.facts, { today }), telemetry },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
