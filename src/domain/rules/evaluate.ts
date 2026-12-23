import { isCovered, isIsoDate, subtractCalendarLead, subtractWorkingDays } from "../calendar/working-days";
import type { ChecklistStatus, EventFacts } from "../event";
import { roundGbp } from "../money";
import { getRulebook } from "./registry";
import type { EvaluateContext, Evaluation, Notice, ReadinessStatus, Requirement } from "./types";

const DONE: ReadonlySet<ChecklistStatus> = new Set(["submitted", "approved"]);

export class UnknownRulebookError extends Error {
  constructor(universityId: string, bodyId: string) {
    super(`No rulebook for ${universityId}/${bodyId}`);
    this.name = "UnknownRulebookError";
  }
}

/**
 * The only entry point for compliance. Pure: same facts, spend, statuses and `today` always give the
 * same answer. Callers re-run it whenever the budget or checklist changes instead of storing the result.
 */
export function evaluate(facts: EventFacts, ctx: EvaluateContext): Evaluation {
  const rulebook = getRulebook(facts.universityId);
  if (!rulebook || !rulebook.bodies.some((b) => b.id === facts.bodyId)) {
    throw new UnknownRulebookError(facts.universityId, facts.bodyId);
  }

  // Fail loudly: NaN compares false against every threshold and would read as "nothing required".
  if (!isIsoDate(ctx.today)) throw new RangeError("evaluate: `today` must be an ISO date (YYYY-MM-DD)");
  const rawSpend = ctx.spendGbp ?? facts.estimatedSpendGbp;
  if (!Number.isFinite(rawSpend) || rawSpend < 0) throw new RangeError("evaluate: spend must be a finite, non-negative number");
  const spendGbp = roundGbp(rawSpend);
  const output = rulebook.rules(facts, spendGbp);
  const notices: Notice[] = [...output.notices];

  const { eventDate } = facts;
  const requirements: Requirement[] = output.requirements.map((r) => {
    let dueDate: string | null = null;
    if (eventDate && r.leadCalendar) dueDate = subtractCalendarLead(eventDate, r.leadCalendar, rulebook.calendar);
    else if (eventDate && r.leadWorkingDays !== null) dueDate = subtractWorkingDays(eventDate, r.leadWorkingDays, rulebook.calendar);
    if (dueDate && r.dueBy && r.dueBy < dueDate) dueDate = r.dueBy;
    return { ...r, dueDate };
  });

  const hasLeadTimes = requirements.some((r) => r.leadWorkingDays !== null || r.leadCalendar);
  if (!facts.eventDate && hasLeadTimes) {
    notices.unshift({
      id: "core.no-date",
      tone: "warning",
      title: "Add an event date to see deadlines",
      body: "Lead times are counted back from the event date.",
      confidence: "verified",
      source: null,
    });
  }
  if (facts.eventDate && facts.eventDate < ctx.today) {
    notices.unshift({
      id: "core.past-date",
      tone: "warning",
      title: "The event date is in the past",
      body: "Check the date. Deadlines below are shown for reference only.",
      confidence: "verified",
      source: null,
    });
  }
  const earliest = requirements.reduce<string | null>(
    (min, r) => (r.dueDate && (!min || r.dueDate < min) ? r.dueDate : min),
    null,
  );
  if (facts.eventDate && earliest && !isCovered(earliest, facts.eventDate)) {
    notices.push({
      id: "core.calendar-coverage",
      tone: "warning",
      title: "Bank holidays not verified for this date",
      body: "Deadlines this far out only exclude weekends and known closures. Recheck nearer the time.",
      confidence: "policy-check",
      source: { title: "GOV.UK bank holidays", url: "https://www.gov.uk/bank-holidays" },
    });
  }

  const outstanding = requirements.filter((r) => !DONE.has(ctx.statuses?.[r.id] ?? "todo"));
  const nextDueDate = outstanding.reduce<string | null>(
    (min, r) => (r.dueDate && (!min || r.dueDate < min) ? r.dueDate : min),
    null,
  );

  let status: ReadinessStatus = "ready";
  if (outstanding.length > 0) status = "action_required";
  // A deadline is missed once today is past it; submitting on the due date is still on time.
  if (outstanding.some((r) => r.dueDate !== null && r.dueDate < ctx.today)) status = "deadline_at_risk";

  return {
    rulebookId: rulebook.id,
    rulebookVersion: rulebook.version,
    bodyId: facts.bodyId,
    status,
    spendGbp,
    requirements,
    notices,
    payment: output.payment,
    nextDueDate,
  };
}

export const STATUS_LABEL: Record<ReadinessStatus, string> = {
  ready: "Ready",
  action_required: "Action required",
  deadline_at_risk: "Deadline at risk",
};
