import "server-only";
import type { AiTelemetry } from "./ai/provider";
import { adminClient } from "./db/admin";

/** Best-effort operational record. Stores measurements only: no prompt, reply or user identifier. */
export async function recordAiCall(task: "extract" | "faq", t: AiTelemetry): Promise<void> {
  try {
    const db = adminClient();
    if (!db) return;
    await db.from("ai_telemetry").insert({
      task,
      provider: t.provider.slice(0, 80),
      model: t.model.slice(0, 120),
      latency_ms: t.latencyMs,
      completion_tokens: t.completionTokens,
      outcome: t.outcome,
    });
  } catch {
    // Telemetry must never fail a user request.
  }
}
