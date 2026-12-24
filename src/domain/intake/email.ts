import { isIsoDate } from "../calendar/working-days";
import type { RequestStatus } from "../processes/request";

/** The longest email this reads. Anything longer is cut, so a huge paste cannot stall the page. */
export const MAX_EMAIL_CHARS = 20_000;

export type EmailOutcome = Extract<RequestStatus, "submitted" | "changes_requested" | "approved" | "rejected">;

export interface EmailReading {
  /** What the email appears to say happened, or null when it is not clear. */
  outcome: EmailOutcome | null;
  /** The words in the email that led to `outcome`, quoted so a person can check them. */
  evidence: string | null;
  /** A ticket or reference number, when one is quoted. */
  reference: string | null;
  /** Dates mentioned, as ISO dates, in the order they appear. They are shown, never applied. */
  dates: string[];
  /** True when the email carries more than one outcome, so a person has to decide. */
  mixed: boolean;
}

// Checked in this order: a refusal or a request for changes outranks the word "approved" appearing elsewhere.
const RULES: ReadonlyArray<{ outcome: EmailOutcome; pattern: RegExp }> = [
  {
    outcome: "rejected",
    pattern:
      // "Not approved yet" is left alone: it is still being looked at, not refused.
      /(?:\b(?:(?:has|have|was|were|is|are)\s+(?:been\s+)?(?:rejected|declined|refused|unsuccessful)|not\s+(?:been\s+)?approved?(?!\s+yet)|(?:unable|not able)\s+to\s+approve|cannot\s+(?:be\s+)?approved?|will\s+not\s+be\s+(?:approved|going\s+ahead))|n['’]t\s+(?:been\s+)?approved?(?!\s+yet))\b/i,
  },
  {
    outcome: "changes_requested",
    pattern:
      /\b(?:(?:has|have|was|were)\s+been\s+(?:returned|sent\s+back)|returned\s+(?:to\s+you\s+)?for\s+(?:changes|amendments?|more\s+information)|(?:please|you\s+(?:will\s+)?need\s+to)\s+(?:amend|update|resubmit|re-submit|revise)|(?:need|require)s?\s+(?:some\s+)?(?:more|further|additional)\s+(?:information|details?)|changes\s+(?:are\s+)?(?:required|requested|needed))\b/i,
  },
  {
    outcome: "approved",
    // "Pleased to confirm receipt" only acknowledges the request, so it is left to the next rule,
    // unless the same sentence goes on to approve it.
    pattern: /\b(?:(?:has|have|was|were|is|are)\s+(?:now\s+)?(?:been\s+)?(?:approved|confirmed|accepted|successful)|(?:pleased|happy)\s+to\s+(?:approve|confirm(?!\s+(?:the\s+)?(?:receipt|(?:that\s+)?(?:we\s+(?:have\s+)?received|we['’]ve\s+received|(?:it|this|your\s+\w+)\s+(?:has|have)\s+been\s+(?:received|submitted|logged)))))|we\s+have\s+approved|(?:received|reviewed|considered|checked)\s+(?:it\s+)?and\s+(?:have\s+)?approved)\b/i,
  },
  {
    outcome: "submitted",
    pattern:
      /\b(?:(?:has|have|was|were)\s+been\s+(?:received|submitted|logged)|we(?:\s+have|['’]ve)?\s+received|(?:(?:we|i)\s+(?:can\s+|hereby\s+)?confirm|(?:pleased|happy|writing|like)\s+to\s+confirm|confirming)\s+(?:the\s+)?receipt|thank\s+you\s+for\s+(?:your\s+)?(?:submitting|submission|request|application|getting\s+in\s+touch)|ticket\s+has\s+been\s+(?:created|raised))\b/i,
  },
];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE_WORDS = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/gi;
// The Union writes dates the British way: day first.
const DATE_SLASHES = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
const DATE_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

const iso = (year: string, month: number, day: string): string | null => {
  const value = `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isIsoDate(value) ? value : null;
};

function datesIn(text: string): string[] {
  const found: Array<{ at: number; date: string }> = [];
  const add = (at: number, date: string | null) => {
    if (date) found.push({ at, date });
  };
  for (const m of text.matchAll(DATE_WORDS)) add(m.index, iso(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]));
  for (const m of text.matchAll(DATE_SLASHES)) add(m.index, iso(m[3], Number(m[2]), m[1]));
  for (const m of text.matchAll(DATE_ISO)) add(m.index, iso(m[1], Number(m[2]), m[3]));
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.date))].slice(0, 10);
}

const REFERENCE =
  /(?:\[#(\d{3,10})\]|\bticket\s*(?:id|number|no\.?|ref(?:erence)?)?\s*(?:is\s*)?[:#]?\s*#?(\d{3,10})\b|\b(?:reference|ref)\s*(?:number|no\.?)?\s*[:#]\s*#?((?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{2,29})\b)/i;

const quote = (text: string, at: number, length: number): string => {
  const from = Math.max(0, text.lastIndexOf("\n", at) + 1, at - 80);
  const lineEnd = text.indexOf("\n", at + length);
  const to = Math.min(lineEnd === -1 ? text.length : lineEnd, at + length + 80);
  return text.slice(from, to).replace(/\s+/g, " ").trim();
};

const CONDITION = /\b(?:once|when|if|until|unless|as\s+soon\s+as|whether|should|in\s+case)\b/i;
// "After" and "before" also open plain phrases ("after careful consideration, ..."), so they only count
// when the decision's own subject follows them directly: "after your event has been approved".
const TIMED = /\b(?:after|before)\s+(?:it|they|this|that|(?:your|the|this|that)\s+[\w-]+)\s*$/i;

/** "Once it has been approved" or "if it is rejected" says what may happen, not what has. */
function isConditional(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 160), at);
  const clause = before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf("!"), before.lastIndexOf("?"), before.lastIndexOf("\n")) + 1);
  return CONDITION.test(clause) || TIMED.test(clause);
}

/**
 * Pure: reads an email from the Union that a committee member pasted in, and suggests what it means
 * for a tracked request. Fixed patterns only: no model reads the email, nothing in it is followed as
 * an instruction, and the result is a suggestion a person confirms. Quoted replies (lines starting
 * with ">") are ignored so the committee's own earlier message is not read as the Union's answer.
 */
export function readUnionEmail(raw: string): EmailReading {
  const text = raw
    .slice(0, MAX_EMAIL_CHARS)
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith(">"))
    .join("\n");
  const hits = RULES.flatMap(({ outcome, pattern }) => {
    for (const m of text.matchAll(new RegExp(pattern.source, "gi"))) {
      if (!isConditional(text, m.index)) return [{ outcome, at: m.index, length: m[0].length }];
    }
    return [];
  });
  const first = hits[0];
  const ref = REFERENCE.exec(text);
  return {
    outcome: first?.outcome ?? null,
    evidence: first ? quote(text, first.at, first.length) : null,
    reference: ref ? (ref[1] ?? ref[2] ?? ref[3]).slice(0, 30) : null,
    dates: datesIn(text),
    // "We have received your request" alongside a decision is normal; two different decisions are not.
    mixed: new Set(hits.filter((h) => h.outcome !== "submitted").map((h) => h.outcome)).size > 1,
  };
}
