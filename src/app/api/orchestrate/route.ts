import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { LlmConfigError, LlmTimeoutError } from "@/lib/llm";
import { generatePlan } from "@/lib/orchestrate";
import { orchestrateRequestSchema } from "@/lib/schemas";
import { savePlan, StoreConfigError } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = orchestrateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const { bundle, telemetry, paymentRouting } = await generatePlan(parsed.data);
    await savePlan(bundle);
    return NextResponse.json({
      planId: bundle.plan.id,
      plan: bundle.plan,
      riskItems: bundle.riskItems,
      budgetItems: bundle.budgetItems,
      faqs: bundle.faqs,
      paymentRouting,
      telemetry,
    });
  } catch (err) {
    if (err instanceof LlmConfigError || err instanceof StoreConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof LlmTimeoutError) {
      return NextResponse.json({ error: err.message }, { status: 504 });
    }
    if (err instanceof ZodError || (err instanceof Error && err.message.includes("valid JSON"))) {
      return NextResponse.json({ error: "The model returned an unusable plan. Please retry." }, { status: 502 });
    }
    console.error("orchestrate failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not generate the plan. Please retry." }, { status: 502 });
  }
}
