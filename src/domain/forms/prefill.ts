import fieldsFile from "./imperial/caf-fields.json";
import { cleanAnswers, isStored, visibleFields } from "./check";
import { COMMITTEE_ADMIN_FORM_URL } from "../processes/imperial/sources";
import type { Answers, FormDefinition, FormField } from "./types";

/**
 * A link that opens the union's own form with the prepared answers already typed in. The committee
 * member still checks every box, adds the personal details and files, and presses Submit themselves.
 * Only answers Society OS keeps go in the link: never a personal-data field and never a file.
 */

type CafKind = "text" | "number" | "bool" | "list" | "date" | "time";
interface CafField { name: string; label: string; kind: string; options?: string[] }
interface CafSection { name: string; label: string; fields: CafField[]; sections: CafSection[] }

const TREE = fieldsFile as { form: string; fields: CafField[]; sections: CafSection[] };

/** Where each request type's questions sit on the form, and the picker that opens them. */
const PICKER = ["WhatDoYouNeedSupportWith", "WHATDOYOUNEEDSUPPORTWITH"] as const;
const SECTION: Readonly<Record<string, readonly string[]>> = {
  "imperial.caf.constitution": ["WhatDoYouNeedSupportWith", "ConstitutionSubmission"],
  "imperial.caf.fundraising": ["WhatDoYouNeedSupportWith", "FUNDRAISINGREQUEST"],
  "imperial.caf.refund": ["RefundRequest"],
  "imperial.caf.email": ["EmailManagement"],
  "imperial.caf.vehicle-check": ["VehicleCheckForm"],
  "imperial.caf.space-access": ["SpaceAccessRequest"],
  "imperial.caf.room-booking": ["RoomBookings"],
  "imperial.caf.sponsorship": ["SPONSORSHIPSUBMISSION"],
  "imperial.caf.funding": ["Funding"],
  "imperial.caf.storage": ["RequestingStorage"],
  "imperial.caf.co-opting": ["CoOpting2"],
  "imperial.caf.report": ["SubmittingAReport"],
};

/** Questions the form words differently from one sub-section to the next, which Society OS asks once. */
const ALSO_WORDED: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  "imperial.caf.fundraising": {
    "charity-name": ["Name of Charity/ Organisation/s"],
    "has-charity-number": ["Does this Charity/Organisation have a Registered Charity Number?", "Does each Charity/Organisation have a Registered Charity Number?"],
    "charity-number": ["Registered Charity Numbers"],
  },
};

/** The form's host answers 404 once the address passes about 4,100 characters. */
export const MAX_PREFILL_URL = 4000;

const same = (a: string, b: string): boolean => a.trim() === b.trim();
const loose = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

interface Found { path: string[]; field: CafField; via: string[] }

function fieldsUnder(section: CafSection, path: string[], via: string[]): Found[] {
  return [
    ...section.fields.map((field) => ({ path: [...path, field.name], field, via })),
    ...section.sections.flatMap((s) => fieldsUnder(s, [...path, s.name], [...via, s.label])),
  ];
}

function sectionAt(path: readonly string[]): CafSection | undefined {
  let at: CafSection | undefined = { name: "", label: "", fields: TREE.fields, sections: TREE.sections };
  for (const name of path) at = at?.sections.find((s) => s.name === name);
  return at;
}

/**
 * The form's own name for one of our questions. The form repeats some questions in several
 * sub-sections, one per answer to an earlier choice: only a sub-section that choice opened is used.
 */
function locate(def: FormDefinition, field: FormField, answers: Answers): Found | undefined {
  const root = SECTION[def.id];
  const section = root && sectionAt(root);
  if (!section) return undefined;
  // A sub-section named after an option of an earlier choice is open only when that option was picked.
  // The form adds "Only" to one such heading. Every other sub-section is always shown.
  const key = (label: string): string => loose(label).replace(/ only$/, "");
  const options = new Set(def.fields.flatMap((f) => f.options ?? []).map(key));
  const chosen = new Set(Object.values(answers).flat().map(key));
  const open = (label: string): boolean => !options.has(key(label)) || chosen.has(key(label));
  const labels = [field.label, ...(ALSO_WORDED[def.id]?.[field.id] ?? [])];
  const all = fieldsUnder(section, [...root], []).filter((f) => f.via.every(open));
  const exact = all.filter((f) => labels.some((l) => same(f.field.label, l)));
  return exact[0] ?? all.find((f) => labels.some((l) => loose(f.field.label) === loose(l)));
}

/** "Charity Cash Bucket(s)", "Charity Cash Bucket" and "Charity Cash Buckets" are one option. */
const optionKey = (text: string): string => loose(text).replace(/ s$/, "").replace(/s$/, "");

/** The form's own spelling of an option: it ignores a choice spelled any other way. */
function optionOn(target: CafField, answer: string): string | undefined {
  if (!target.options) return answer;
  return target.options.find((o) => o === answer) ?? target.options.find((o) => loose(o) === loose(answer)) ?? target.options.find((o) => optionKey(o) === optionKey(answer));
}

function valueFor(target: CafField, field: FormField, answer: string | string[]): unknown {
  const kind = target.kind as CafKind;
  if (kind === "list") {
    // An option this part of the form does not offer cannot be ticked there at all, so the rest still go.
    const picked = (Array.isArray(answer) ? answer : [answer]).flatMap((a) => optionOn(target, a) ?? []);
    return picked.length > 0 ? picked : undefined;
  }
  if (Array.isArray(answer)) return undefined;
  if (kind === "bool") return answer === "Yes" ? true : answer === "No" ? false : undefined;
  if (kind === "number") return Number.isFinite(Number(answer)) ? Number(answer) : undefined;
  if (kind === "date") return field.kind === "date" ? answer : undefined;
  if (kind === "time") return field.kind === "time" ? answer : undefined;
  return optionOn(target, answer);
}

function put(entry: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let at = entry;
  for (const name of path.slice(0, -1)) at = (at[name] ??= {}) as Record<string, unknown>;
  at[path[path.length - 1]] = value;
}

/**
 * A question and its answer as the Committee Admin Form words them where this pack lands: the form
 * repeats questions across its parts with small changes of wording and spelling. Undefined for any
 * other form, or a question the form does not ask there.
 */
export function wordingOnForm(def: FormDefinition, field: FormField, answers: Answers): { label: string; value: string | string[] } | undefined {
  const answer = answers[field.id];
  if (def.url !== COMMITTEE_ADMIN_FORM_URL || !SECTION[def.id] || answer === undefined) return undefined;
  const found = locate(def, field, answers);
  if (!found) return undefined;
  const spelt = (a: string) => optionOn(found.field, a) ?? a;
  const picks = field.kind === "choice" || field.kind === "multi";
  return { label: found.field.label, value: !picks ? answer : Array.isArray(answer) ? answer.map(spelt) : spelt(answer) };
}

export interface Prefill {
  /** The union's form, opened with the answers in place. */
  url: string;
  /** Questions the link fills in. */
  filled: FormField[];
  /** Answered questions the link could not carry: copy these across by hand. */
  byHand: FormField[];
}

/** Null when the form is not one this can prefill. */
export function prefillLink(def: FormDefinition, raw: Answers): Prefill | null {
  if (def.url !== COMMITTEE_ADMIN_FORM_URL || TREE.form !== COMMITTEE_ADMIN_FORM_URL || !SECTION[def.id]) return null;
  const answers = cleanAnswers(def, raw);
  const placed: Array<{ field: FormField; path: string[]; value: unknown; size: number }> = [];
  const byHand: FormField[] = [];
  for (const field of visibleFields(def, answers)) {
    const answer = answers[field.id];
    if (!isStored(field) || answer === undefined) continue;
    const found = locate(def, field, answers);
    const value = found && valueFor(found.field, field, answer);
    if (found && value !== undefined) placed.push({ field, path: found.path, value, size: encodeURIComponent(JSON.stringify(value)).length });
    else byHand.push(field);
  }

  const build = (items: typeof placed): string => {
    const entry: Record<string, unknown> = {};
    put(entry, PICKER, def.title);
    for (const item of items) put(entry, item.path, item.value);
    return `${def.url}?entry=${encodeURIComponent(JSON.stringify(entry))}`;
  };
  // Too long for a link: the longest answers are left to copy by hand, the short ones stay.
  const kept = [...placed];
  while (kept.length > 0 && build(kept).length > MAX_PREFILL_URL) {
    const longest = kept.reduce((a, b) => (b.size > a.size ? b : a));
    kept.splice(kept.indexOf(longest), 1);
    byHand.push(longest.field);
  }
  const order = new Map(def.fields.map((f, i) => [f.id, i]));
  byHand.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return { url: build(kept), filled: kept.map((k) => k.field), byHand };
}
