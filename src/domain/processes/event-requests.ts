import type { EventFacts } from "../event";
import { IMPERIAL } from "../rules/rulebooks/imperial";
import type { Evaluation } from "../rules/types";
import { getProcess } from "./registry";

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
