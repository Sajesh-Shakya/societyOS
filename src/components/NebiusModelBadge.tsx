import type { Telemetry } from "@/lib/types";

export function badgeText(t: Telemetry): string {
  const label = t.provider === "nebius-token-factory" ? "Nebius Token Factory" : "Dev fallback LLM (not Nebius)";
  const parts = [t.model, `${t.latencyMs} ms`];
  if (typeof t.tokensPerSec === "number") parts.push(`${t.tokensPerSec} tok/s`);
  return `${label} | ${parts.join(" | ")}`;
}

/** Shows REAL measured runtime telemetry from the last AI call (never hardcoded). */
export function NebiusModelBadge({ telemetry }: { telemetry: Telemetry | null | undefined }) {
  if (!telemetry) {
    return (
      <span data-nebius-badge="idle" className="inline-flex rounded-full border border-slate-300 bg-slate-50 px-3 py-1 font-mono text-xs text-slate-500">
        Nebius Token Factory | awaiting first AI call
      </span>
    );
  }
  const isNebius = telemetry.provider === "nebius-token-factory";
  return (
    <span
      data-nebius-badge="true"
      className={`inline-flex rounded-full border px-3 py-1 font-mono text-xs ${
        isNebius ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"
      }`}
    >
      {badgeText(telemetry)}
    </span>
  );
}
