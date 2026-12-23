import type { CalendarLead, DateRange, WorkingCalendar } from "../calendar/working-days";
import type { ChecklistStatus, EventFacts, OwnerRole } from "../event";

/** `verified` cites a union source. `policy-check` is a configurable default to confirm with the union. */
export type Confidence = "verified" | "policy-check";

export interface Source {
  title: string;
  url: string;
}

export type ReadinessStatus = "ready" | "action_required" | "deadline_at_risk";

export interface Requirement {
  /** Stable id: checklist rows, reminders and calendar entries key on it. */
  id: string;
  title: string;
  /** What the committee has to do, in one or two sentences. */
  action: string;
  /** Where it is filed, e.g. "eActivities". */
  system: string;
  /** Facts that triggered it, for "why am I seeing this". */
  because: string[];
  leadWorkingDays: number | null;
  /** Set instead of `leadWorkingDays` when the union publishes the lead time in weeks or months. */
  leadCalendar?: CalendarLead;
  /** A dated cut-off the union publishes for this event date; wins when it is earlier than the lead time. */
  dueBy?: string;
  /** Last day to submit, or null when there is no event date or no lead time. */
  dueDate: string | null;
  /** Set when the lead time is a recommended buffer rather than a published rule. */
  leadConfidence?: Confidence;
  confidence: Confidence;
  source: Source | null;
  defaultOwner: OwnerRole;
}

export interface Notice {
  id: string;
  tone: "info" | "warning";
  title: string;
  body: string;
  confidence: Confidence;
  source: Source | null;
}

export interface PaymentRoute {
  id: string;
  label: string;
  rationale: string;
  warnings: string[];
  source: Source | null;
}

export interface Evaluation {
  rulebookId: string;
  rulebookVersion: string;
  bodyId: string;
  status: ReadinessStatus;
  /** Spend figure the thresholds were tested against. */
  spendGbp: number;
  requirements: Requirement[];
  notices: Notice[];
  payment: PaymentRoute;
  /** Earliest due date among outstanding requirements. */
  nextDueDate: string | null;
}

export interface EvaluateContext {
  /** ISO date. Passed in so the engine never reads the clock. */
  today: string;
  /** Live budget total; replaces `facts.estimatedSpendGbp` when provided. */
  spendGbp?: number;
  /** Checklist progress by requirement id. Missing ids count as `todo`. */
  statuses?: Readonly<Record<string, ChecklistStatus>>;
}

export interface SubBody {
  id: string;
  name: string;
  shortName: string;
  /** Shown when this body is selected, e.g. the Athletic Union warning. */
  notice?: string;
}

export interface Preset {
  id: string;
  label: string;
  /** "high" presets need a risk-assessment submission; "low" presets do not. */
  trigger: "high" | "low";
  bodyId: string;
  /** Event date offset used to fill the `{date}` token, so presets never go stale. */
  daysAhead: number;
  text: string;
}

/** What a rulebook's rule functions produce, before deadlines and status are worked out. */
export interface RuleOutput {
  requirements: Array<Omit<Requirement, "dueDate">>;
  notices: Notice[];
  payment: PaymentRoute;
}

export interface Rulebook {
  id: string;
  /** Union or guild name, e.g. "Imperial College Union". */
  name: string;
  university: string;
  shortName: string;
  /** Bump when a threshold, lead time or source changes. */
  version: string;
  academicYear: string;
  bodies: readonly SubBody[];
  calendar: WorkingCalendar & { closures: readonly DateRange[] };
  /** Names of the systems this union already uses; shown in "you keep using…" copy. */
  systems: readonly string[];
  presets: readonly Preset[];
  /** Pure: facts and spend in, requirements out. No dates, no clock. */
  rules(facts: EventFacts, spendGbp: number): RuleOutput;
}
