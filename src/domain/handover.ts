import { addDays } from "./calendar/working-days";
import type { PlanContent } from "./event";
import { generateFaqs } from "./faq";
import type { Checklist } from "./plan-eval";

/**
 * Copies an event for next year's committee. The date moves 52 weeks so it stays on the same
 * weekday; who owns each submission and the handover notes are kept, progress starts again.
 */
export function cloneForNextYear(content: PlanContent, checklist: Checklist): { content: PlanContent; checklist: Checklist } {
  const { eventDate } = content.facts;
  const facts = { ...content.facts, eventDate: eventDate ? addDays(eventDate, 364) : null };
  const next = { ...content, facts };
  const fresh: Checklist = {};
  for (const [id, entry] of Object.entries(checklist)) fresh[id] = { ...entry, status: "todo" };
  return { content: { ...next, faqItems: generateFaqs(next) }, checklist: fresh };
}
