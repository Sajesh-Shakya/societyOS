import { academicYearOf } from "./academic-year";
import { addDays } from "./calendar/working-days";
import type { PlanContent } from "./event";
import { generateFaqs } from "./faq";
import type { Checklist } from "./plan-eval";

/** 52 weeks on, or 53 when that would still fall in the same academic year (the first days of August). */
function sameWeekdayNextYear(date: string): string {
  const shifted = addDays(date, 364);
  return academicYearOf(shifted) === academicYearOf(date) ? addDays(date, 371) : shifted;
}

/**
 * Copies an event for next year's committee. The date moves to the same weekday next
 * academic year; who owns each submission and the handover notes are kept, progress starts again.
 */
export function cloneForNextYear(content: PlanContent, checklist: Checklist): { content: PlanContent; checklist: Checklist } {
  const { eventDate } = content.facts;
  const facts = { ...content.facts, eventDate: eventDate ? sameWeekdayNextYear(eventDate) : null };
  const next = { ...content, facts };
  const fresh: Checklist = {};
  for (const [id, entry] of Object.entries(checklist)) fresh[id] = { ...entry, status: "todo" };
  return { content: { ...next, faqItems: generateFaqs(next) }, checklist: fresh };
}
