import type { Telemetry } from "@/lib/types";

export function badgeText(t: Telemetry): string {
  const label =
    t.provider === "nebius-token-factory"
      ? "Nebius Token Factory"
      : t.provider === "asi-one"
        ? "ASI:One"
        : "Dev fallback LLM (not Nebius)";
  const parts = [t.model, `${t.latencyMs} ms`];
  if (typeof t.tokensPerSec === "number") parts.push(`${t.tokensPerSec} tok/s`);
  return `${label} | ${parts.join(" | ")}`;
}

/** Shows REAL measured runtime telemetry from the last AI call (never hardcoded). */
export function NebiusModelBadge({ telemetry }: { telemetry: Telemetry | null | undefined }) {
  if (!telemetry) return null; // nothing to show until a real AI call has been measured
  const dot =
    telemetry.provider === "nebius-token-factory" ? "bg-go" : telemetry.provider === "asi-one" ? "bg-accent" : "bg-warn";
  return (
    <span data-nebius-badge="true" className="inline-flex items-center gap-2 text-xs text-mute">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
      {badgeText(telemetry)}
    </span>
  );
}
