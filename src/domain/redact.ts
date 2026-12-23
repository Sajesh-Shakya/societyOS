import type { PlanContent } from "./event";

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** UK and international phone numbers: 10 or more digits with optional +, spaces, dashes or brackets. */
const PHONE = /(?:\+|\b0)(?:[\s().-]*\d){9,14}\b/g;
/** Imperial CIDs and similar 8-digit student numbers. */
const STUDENT_NUMBER = /\b\d{8,9}\b/g;

/** Never longer than what it replaces, so redacted text still fits its field. */
const marker = (match: string): string => (match.length >= 9 ? "[removed]" : "[…]");

export const redactContacts = (text: string): string =>
  text.replace(EMAIL, marker).replace(PHONE, marker).replace(STUDENT_NUMBER, marker);

/**
 * Removes contact details from every free-text field. Applied before a plan becomes a public demo:
 * a best-effort backstop for the "no personal data" notice, not a substitute for it.
 */
export function redactPlan(content: PlanContent): PlanContent {
  const { facts } = content;
  return {
    facts: {
      ...facts,
      title: redactContacts(facts.title),
      summary: redactContacts(facts.summary),
      location: redactContacts(facts.location),
    },
    riskItems: content.riskItems.map((r) => ({
      ...r,
      hazard: redactContacts(r.hazard),
      whoHarmed: redactContacts(r.whoHarmed),
      controls: redactContacts(r.controls),
    })),
    budgetItems: content.budgetItems.map((b) => ({ ...b, label: redactContacts(b.label) })),
    faqItems: content.faqItems.map((f) => ({ question: redactContacts(f.question), answer: redactContacts(f.answer) })),
  };
}
