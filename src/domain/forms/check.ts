import { z } from "zod";
import { addWorkingDays, isIsoDate, NO_CLOSURES, type WorkingCalendar } from "../calendar/working-days";
import type { Answers, FormDefinition, FormField } from "./types";

/** What may be stored for a form: short text or lists of short text, never files. */
export const AnswersSchema = z
  .record(z.string().max(60), z.union([z.string().max(2500), z.array(z.string().max(200)).max(40)]))
  .refine((v) => Object.keys(v).length <= 150, "Too many answers");

const asList = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : value ? [value] : []);

/** Fields the union's form would show for these answers, in form order. */
export function visibleFields(def: FormDefinition, answers: Answers): FormField[] {
  const shown = new Set<string>();
  // Controllers always come before the fields they reveal, so one pass in form order is enough.
  for (const field of def.fields) {
    const rule = field.showIf;
    if (!rule || (shown.has(rule.field) && asList(answers[rule.field]).some((v) => rule.in.includes(v)))) shown.add(field.id);
  }
  return def.fields.filter((f) => shown.has(f.id));
}

/** True for fields whose answer Society OS keeps: not files and not personal data. */
export const isStored = (field: FormField): boolean => field.kind !== "upload" && !field.enterOnForm;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The longest answer kept for a field. Short kinds get a short cap so a stray paste cannot bloat a pack. */
export const maxLengthOf = (field: FormField): number =>
  field.maxLength ?? (field.kind === "longtext" ? 2500 : field.kind === "text" ? 300 : 40);

/**
 * Drops everything that should not be kept: unknown fields, files, personal-data fields, answers to
 * hidden questions, and options the form does not offer. Run before storing and after loading.
 */
export function cleanAnswers(def: FormDefinition, raw: unknown): Answers {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  // Each field is judged on its own: one bad or oversized value must not throw the rest away.
  const given = raw as Record<string, unknown>;
  const clean: Answers = {};
  // Form order matters: a hidden question's answer is dropped before anything it controls is looked at.
  for (const field of def.fields) {
    if (!isStored(field)) continue;
    const rule = field.showIf;
    if (rule && !asList(clean[rule.field]).some((v) => rule.in.includes(v))) continue;
    const value = given[field.id];
    if (field.kind === "multi") {
      const picked = (Array.isArray(value) ? value : []).filter((v): v is string => typeof v === "string" && Boolean(field.options?.includes(v)));
      if (picked.length > 0) clean[field.id] = [...new Set(picked)];
      continue;
    }
    if (typeof value !== "string") continue;
    if (field.kind === "choice" || field.kind === "confirm") {
      // An option is kept whole or not at all: it is never cut to a length.
      if (field.options?.includes(value)) clean[field.id] = value;
      continue;
    }
    const text = value.trim().slice(0, maxLengthOf(field));
    if (text) clean[field.id] = text;
  }
  return clean;
}

export interface Problem {
  fieldId: string;
  message: string;
}

export interface CheckContext {
  today: string;
  calendar?: WorkingCalendar;
}

type Rule = (answers: Answers, ctx: CheckContext) => Problem[];

const text = (answers: Answers, id: string): string => (typeof answers[id] === "string" ? (answers[id] as string) : "");
const amount = (answers: Answers, id: string): number | null => (text(answers, id) && Number.isFinite(Number(text(answers, id))) ? Number(text(answers, id)) : null);
const date = (answers: Answers, id: string): string | null => (isIsoDate(text(answers, id)) ? text(answers, id) : null);

/** The 31 July that ends the academic year a date falls in. */
export const yearEnd = (iso: string): string => `${Number(iso.slice(0, 4)) + (iso.slice(5) > "07-31" ? 1 : 0)}-07-31`;

/** Checks the union states on the form or in its guidance. Each is a fixed rule, never a judgement. */
const RULES: Record<string, Rule> = {
  "imperial.caf.room-booking": (a, { today, calendar = NO_CLOSURES }) => {
    const out: Problem[] = [];
    const start = date(a, "start-date");
    const earliest = addWorkingDays(today, 5, calendar);
    if (start && start < earliest) out.push({ fieldId: "start-date", message: `The start date must be at least 5 working days after you submit. Submitted today, the earliest is ${earliest}.` });
    const [from, to] = [text(a, "start-time"), text(a, "end-time")];
    if (TIME.test(from) && TIME.test(to) && to <= from) out.push({ fieldId: "end-time", message: "The end time must be after the start time." });
    return out;
  },
  "imperial.caf.sponsorship": (a) => {
    const out: Problem[] = [];
    const [start, end] = [date(a, "start"), date(a, "end")];
    if (start && end && end <= start) out.push({ fieldId: "end", message: "The agreement must end after it starts." });
    if (start && end && end > yearEnd(start)) out.push({ fieldId: "end", message: `Agreements end by 31 July. The latest end date is ${yearEnd(start)}.` });
    return out;
  },
  "imperial.caf.refund": (a) => {
    const [cost, refund] = [amount(a, "cost"), amount(a, "amount")];
    return cost !== null && refund !== null && refund > cost ? [{ fieldId: "amount", message: "The refund cannot be more than the product cost." }] : [];
  },
  "imperial.caf.fundraising": (a) => {
    const out: Problem[] = [];
    if (text(a, "has-charity-number") === "No") out.push({ fieldId: "has-charity-number", message: "You may only fundraise for an organisation with a registered charity number. Speak to the Activities Team before going further." });
    for (const id of ["held-by-union", "follow-policies"]) {
      if (text(a, id) === "No") out.push({ fieldId: id, message: "The Union will not approve fundraising unless the answer is Yes." });
    }
    return out;
  },
  "imperial.caf.funding": (a) => {
    const out: Problem[] = [];
    const [start, end] = [date(a, "t-start"), date(a, "t-end")];
    if (start && end && end < start) out.push({ fieldId: "t-end", message: "The trip cannot end before it starts." });
    if (text(a, "r-has-proposal") === "No") out.push({ fieldId: "r-has-proposal", message: "Submit the event proposal first: the form asks for its ID." });
    return out;
  },
  "imperial.caf.co-opting": (a, { today }) => {
    const meeting = date(a, "meeting-date");
    return meeting && meeting > today ? [{ fieldId: "meeting-date", message: "The committee meeting must already have happened." }] : [];
  },
};

function formatProblems(field: FormField, value: string): Problem[] {
  if (field.kind === "number" && !(Number.isFinite(Number(value)) && Number(value) >= 0)) return [{ fieldId: field.id, message: "Use a number, without a currency sign." }];
  if (field.kind === "date" && !isIsoDate(value)) return [{ fieldId: field.id, message: "Use a real date." }];
  if (field.kind === "time" && !TIME.test(value)) return [{ fieldId: field.id, message: "Use a 24-hour time such as 18:30." }];
  return [];
}

export interface FormCheck {
  /** Required questions Society OS keeps an answer for that are still empty. */
  missing: FormField[];
  problems: Problem[];
  /** Personal details to type on the union's form; never stored here. */
  onForm: FormField[];
  /** Files to have ready. */
  uploads: FormField[];
  /** Nothing missing and no problems. The committee member still reviews and submits. */
  ready: boolean;
}

/** Pure: what is still needed before a committee member can submit the union's form. */
export function checkAnswers(def: FormDefinition, raw: Answers, ctx: CheckContext): FormCheck {
  const answers = cleanAnswers(def, raw);
  const shown = visibleFields(def, answers);
  const missing = shown.filter((f) => f.required && isStored(f) && answers[f.id] === undefined);
  const problems = [
    ...shown.flatMap((f) => (typeof answers[f.id] === "string" ? formatProblems(f, answers[f.id] as string) : [])),
    ...(RULES[def.id]?.(answers, ctx) ?? []),
  ];
  return {
    missing,
    problems,
    onForm: shown.filter((f) => f.enterOnForm),
    uploads: shown.filter((f) => f.kind === "upload"),
    ready: missing.length === 0 && problems.length === 0,
  };
}
