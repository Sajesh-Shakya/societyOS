import { BadgeCheck } from "lucide-react";
import type { Confidence, ReadinessStatus, Source } from "@/domain/rules/types";
import { STATUS_LABEL } from "@/domain/rules/evaluate";

const STATUS_STYLE: Record<ReadinessStatus, string> = {
  ready: "border-go-line bg-go-soft text-go",
  action_required: "border-warn-line bg-warn-soft text-warn",
  deadline_at_risk: "border-stop-line bg-stop-soft text-stop",
};

export function StatusPill({ status }: { status: ReadinessStatus }) {
  return (
    <span className={`pill ${STATUS_STYLE[status]}`}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-current" />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Verified rules cite a union page. Everything else is labelled so nobody mistakes it for policy. */
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return confidence === "verified" ? (
    <span className="pill border-line bg-card text-mute"><BadgeCheck aria-hidden size={14} strokeWidth={1.75} />Verified rule</span>
  ) : (
    <span className="pill border-warn-line bg-warn-soft text-warn">
      Confirm with your union
    </span>
  );
}

/** Source URLs come from the rulebooks in this repository, never from user input. */
export function SourceLink({ source }: { source: Source | null }) {
  if (!source) return null;
  return (
    <a href={source.url} target="_blank" rel="noopener noreferrer" className="link text-sm">
      Source: {source.title}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
