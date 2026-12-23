import type { PlanContent } from "./event";

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** UK and international phone numbers: 10 or more digits with optional +, spaces, dashes or brackets. */
const PHONE = /(?:\+|\b0)(?:[\s().-]*\d){9,14}\b/g;
/**
 * Numbers written without a leading + or 0, e.g. "447700900123" or "7700 900123". ISO dates are left
 * alone, and so are numbers introduced as an ID, code or reference (e.g. a meeting ID attendees need).
 */
const BARE_PHONE = /(?<![\d£.,:/-]|\d[ -]|\b(?:id|code|passcode|ref|reference|booking|order|invoice)\b[\s:#.-]*)(?!\d{4}-\d{2}-\d{2})(?:\d[ -]?){9,14}\d(?![:/.,-]?\d)/gi;
/** "alice at imperial dot ac dot uk". */
const SPELLED_EMAIL = /[\w.+-]+\s+(?:at|\(at\)|\[at\])\s+[\w-]+(?:\s+(?:dot|\(dot\)|\[dot\])\s+[\w-]+)+/gi;
/** Social handles such as "@alice.smith". */
const HANDLE = /(?<![\w@])@[a-z][\w.]*\w/gi;
/** Imperial CIDs and similar 8-digit student numbers. */
const STUDENT_NUMBER = /\b\d{8,9}\b/g;

/** Never longer than what it replaces, so redacted text still fits its field. */
const marker = (match: string): string => (match.length >= 9 ? "[removed]" : "[…]");

export const redactContacts = (text: string): string =>
  text
    .replace(EMAIL, marker)
    .replace(SPELLED_EMAIL, marker)
    .replace(HANDLE, marker)
    .replace(PHONE, marker)
    .replace(BARE_PHONE, marker)
    .replace(STUDENT_NUMBER, marker);

/**
 * Removes contact details from every free-text field. Applied before a plan becomes a public demo:
 * a best-effort backstop for the "no personal data" notice, not a substitute for it. Names are not
 * covered: they cannot be told apart from venues and society names.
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
