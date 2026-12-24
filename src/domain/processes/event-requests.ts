import type { ChecklistEntry, ChecklistStatus, EventFacts } from "../event";
import { IMPERIAL } from "../rules/rulebooks/imperial";
import type { Evaluation } from "../rules/types";
import { getProcess } from "./registry";
import type { RequestStatus } from "./request";

/** A union request an event needs, worked out from its confirmed facts. */
export interface SuggestedRequest {
  processId: string;
  /** The lead-time case to track it under; empty for the usual one. */
  variant: string;
  /** Facts that triggered it. */
  because: string[];
  /**
   * The needed-by date to track it with, so the tracker lands on the same deadline as the plan.
   * The event date where the process has its own lead time; the plan's due date where it has none;
   * null when the event date says nothing about it, as with a claim made afterwards.
   */
  neededBy: string | null;
}

/** A process the facts cannot detect. The committee answers the question. */
export interface OptionalRequest {
  processId: string;
  question: string;
}

export interface EventRequests {
  needed: SuggestedRequest[];
  optional: OptionalRequest[];
}

/** The longest activity-proposal case that applies, mirroring the rulebook's `proposalLead`. */
function proposalVariant(f: EventFacts): string {
  if (f.isInternational || f.headcount >= IMPERIAL.largeEventHeadcount) return "large-or-international";
  if (f.hasExternalSpeaker) return "external-speaker";
  if (f.isOvernight) return "uk-trip";
  return "";
}

const IMPERIAL_OPTIONAL: readonly OptionalRequest[] = [
  { processId: "imperial.food", question: "Serving or selling food?" },
  { processId: "imperial.alcohol", question: "Providing alcohol or drinks tokens?" },
  { processId: "imperial.fundraising", question: "Collecting money for a charity or for your group?" },
  { processId: "imperial.film-screening", question: "Showing a film?" },
  { processId: "imperial.minibus", question: "Travelling by Union minibus?" },
  { processId: "imperial.equipment-hire", question: "Borrowing Union equipment or a card machine?" },
  { processId: "imperial.union-venue", question: "Using a Union venue such as the Concert Hall or a bar?" },
  { processId: "imperial.sponsorship", question: "Is a sponsor paying towards it?" },
];

/**
 * Pure: the union requests an event needs. The rule engine has already decided which submissions
 * apply; this maps them, and a few facts it does not turn into requirements, onto processes a
 * society can track. Nothing here is a judgement or comes from a model.
 */
export function suggestRequests(facts: EventFacts, evaluation: Pick<Evaluation, "requirements" | "payment" | "spendGbp">): EventRequests {
  if (facts.universityId !== "imperial") return { needed: [], optional: [] };
  const needed: SuggestedRequest[] = [];
  const add = (processId: string, because: string[], extra: Partial<SuggestedRequest> = {}) => {
    const process = getProcess(processId);
    if (!process || needed.some((n) => n.processId === processId)) return;
    const planDue = evaluation.requirements.find((r) => r.id === processId)?.dueDate ?? null;
    needed.push({ processId, variant: "", because, neededBy: process.lead ? facts.eventDate : (planDue ?? facts.eventDate), ...extra });
  };

  // Requirement ids are process ids wherever the rulebook and the registry describe the same submission.
  for (const r of evaluation.requirements) {
    add(r.id, r.because, r.id === "imperial.activity-proposal" ? { variant: proposalVariant(facts) } : {});
  }
  if (facts.hasExternalSpeaker) add("imperial.external-speaker", ["External speaker"]);
  if (facts.isTicketed || facts.sellsMerch) {
    add("imperial.tickets", [facts.isTicketed && "Sells tickets", facts.sellsMerch && "Sells merchandise"].filter((r): r is string => Boolean(r)));
  }
  if (facts.hasExternalCoach) add("imperial.coaches", ["External coach or instructor"]);
  if (evaluation.payment.id === "imperial.purchase-order") {
    add("imperial.purchase-order", [evaluation.payment.label]);
  } else if (evaluation.spendGbp > 0) {
    // A claim is made after the money is spent, so the event date is not its deadline.
    add("imperial.claim", [evaluation.payment.label], { neededBy: null });
  }

  return { needed, optional: IMPERIAL_OPTIONAL.filter((o) => getProcess(o.processId) && !needed.some((n) => n.processId === o.processId)) };
}

/** A request title for an event, within the stored limit. */
export const eventRequestTitle = (processTitle: string, eventTitle: string): string => `${eventTitle}: ${processTitle}`.slice(0, 120).trim();

export interface LinkedRequest {
  processId: string;
  status: RequestStatus;
  neededBy: string | null;
  variant: string;
  submittedOn: string | null;
}

export type RequestPatch = Partial<Pick<LinkedRequest, "neededBy" | "variant" | "status" | "submittedOn">>;

/**
 * Pure: what a request linked to an event must change to after the event is saved, or null when it is
 * already in step. Only a request still being prepared follows the event's dates: once it has been
 * submitted the dates are history. A checklist row marked submitted or approved moves the request with it,
 * a submitted request becomes approved when its row does, and a rejected one whose row is ticked again
 * is being sent again.
 */
export function requestAfterEvent(
  request: LinkedRequest,
  facts: EventFacts,
  plan: EventRequests,
  checklistStatus: ChecklistStatus | undefined,
  todayIso: string,
): RequestPatch | null {
  const needed = plan.needed.find((n) => n.processId === request.processId);
  const sent = checklistStatus === "submitted" || checklistStatus === "approved";
  // A submitted request only follows the event one step further: the checklist row being ticked approved.
  if (request.status === "submitted") return needed && checklistStatus === "approved" ? { status: "approved" } : null;
  // Rejecting a request puts its checklist row back to do, so the row ticked again is a resubmission.
  if (request.status === "rejected") return needed && sent ? { status: checklistStatus, submittedOn: todayIso } : null;
  if (request.status !== "preparing") return null;
  const patch: RequestPatch = {};
  const neededBy = needed ? needed.neededBy : facts.eventDate;
  // An event with no date yet says nothing about when: a date set on the request by hand stays.
  if (neededBy && neededBy !== request.neededBy) patch.neededBy = neededBy;
  const variant = needed?.variant ?? "";
  // The facts cannot tell a Union venue, so that case, picked by hand, stays unless the event needs a longer one.
  const keepsOwn = request.variant === "union-venue" && (variant === "" || variant === "uk-trip");
  if (needed && !keepsOwn && variant !== request.variant) patch.variant = variant;
  if (needed && sent) {
    patch.status = checklistStatus;
    patch.submittedOn = todayIso;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

const CHECKLIST_FOR: Partial<Record<RequestStatus, ChecklistStatus>> = {
  preparing: "todo",
  submitted: "submitted",
  changes_requested: "drafted",
  approved: "approved",
  // A rejected submission has to be made again, so the plan must not go on showing it as sent.
  rejected: "todo",
};

/**
 * Pure: the event checklist row to write after a linked request changes status, or null when there is
 * nothing to change. A row is only added for a submission the plan actually requires, and a row
 * already marked drafted is not pushed back to "to do".
 */
export function checklistAfterRequest(
  processId: string,
  status: RequestStatus,
  evaluation: Pick<Evaluation, "requirements">,
  current: ChecklistEntry | undefined,
): ChecklistEntry | null {
  const requirement = evaluation.requirements.find((r) => r.id === processId);
  const next = CHECKLIST_FOR[status];
  // A row left over from when the plan needed this submission still follows the request: left saying
  // "submitted" under a rejected request, it would read as a resubmission once the plan needs it again.
  const defaultOwner = requirement?.defaultOwner ?? current?.ownerRole;
  if (!defaultOwner || !next) return null;
  const before = current?.status ?? "todo";
  if (before === next || (next === "todo" && before === "drafted")) return null;
  return { requirementId: processId, ownerRole: current?.ownerRole ?? defaultOwner, status: next, notes: current?.notes ?? "" };
}
