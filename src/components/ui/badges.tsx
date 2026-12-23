import type { Confidence, ReadinessStatus, Source } from "@/domain/rules/types";
import { STATUS_LABEL } from "@/domain/rules/evaluate";

const STATUS_STYLE: Record<ReadinessStatus, string> = {
  ready: "border-go/40 bg-go-soft text-go",
  action_required: "border-warn/40 bg-warn-soft text-warn",
  deadline_at_risk: "border-stop/40 bg-stop-soft text-stop",
};

export function StatusPill({ status }: { status: ReadinessStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-sm font-semibold ${STATUS_STYLE[status]}`}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-current" />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Verified rules cite a union page. Everything else is labelled so nobody mistakes it for policy. */
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return confidence === "verified" ? (
    <span className="inline-flex rounded-[3px] border border-go/40 bg-go-soft px-1.5 py-0.5 text-xs font-semibold text-go">Verified rule</span>
  ) : (
    <span className="inline-flex rounded-[3px] border border-warn/40 bg-warn-soft px-1.5 py-0.5 text-xs font-semibold text-warn">
      Confirm with your union
    </span>
  );
}

/** Source URLs come from the rulebooks in this repository, never from user input. */
export function SourceLink({ source }: { source: Source | null }) {
  if (!source) return null;
  return (
    <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
      Source: {source.title}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
