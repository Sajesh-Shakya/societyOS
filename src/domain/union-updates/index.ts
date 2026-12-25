import { z } from "zod";
import { academicYearOf } from "../academic-year";
import { addDays, isIsoDate } from "../calendar/working-days";
import imperial from "./imperial.json";

/**
 * Dated things a union announces during the year: a closure, a cut-off, a process opening late.
 * They sit beside the standing rules in src/domain/processes and never replace them.
 *
 * Every update is a line in a JSON file in this folder, quoted word for word from the union's own
 * page. The newsletter job only ever adds one as "proposed"; a person changes it to "approved" in a
 * pull request, and only approved updates are read by the app. Nothing is deleted: an update stops
 * applying once its dates have passed, or when a newer approved one names it in `supersedes`.
 */
export const UPDATE_KINDS = ["launch", "delay", "deadline", "closure", "reminder", "info"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];

export const UPDATE_KIND_LABEL: Record<UpdateKind, string> = {
  launch: "Now open",
  delay: "Delayed",
  deadline: "Deadline",
  closure: "Closure",
  reminder: "Reminder",
  info: "Update",
};

/** Where a quoted update may link: the union's sites and its Mailchimp newsletter archive. */
export const UPDATE_SOURCE_HOSTS: readonly string[] = [
  "mailchi.mp",
  "us13.campaign-archive.com",
  "imperialcollegeunion.freshdesk.com",
  "www.imperialcollegeunion.org",
  "eactivities.union.ic.ac.uk",
];

export const UPDATE_ID = /^[a-z]+\.\d{4}-\d{2}-\d{2}\.[a-z0-9-]{2,60}$/;
const PROCESS_ID = /^[a-z]+\.[a-z0-9-]{2,60}$/;
const isoDate = z.string().refine(isIsoDate, "Use a real YYYY-MM-DD date");

export const UnionUpdateSchema = z
  .object({
    /** "<union>.<published date>.<slug>", e.g. "imperial.2026-12-18.winter-closure". */
    id: z.string().regex(UPDATE_ID),
    universityId: z.string().regex(/^[a-z]+$/),
    /** A ProcessDefinition id, or null when the update is about the union as a whole. */
    processId: z.string().regex(PROCESS_ID).nullable(),
    kind: z.enum(UPDATE_KINDS),
    title: z.string().trim().min(3).max(120),
    /** First and last day the update covers: the closure, or the activity dates a cut-off is for. */
    appliesFrom: isoDate.nullable(),
    appliesTo: isoDate.nullable(),
    /** The day a committee has to act by. */
    dueBy: isoDate.nullable(),
    /** The union's own words, copied exactly. The newsletter job rejects a quote it cannot find in the issue. */
    quote: z.string().trim().min(10).max(600),
    sourceTitle: z.string().trim().min(3).max(200),
    sourceUrl: z.string().refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return url.protocol === "https:" && UPDATE_SOURCE_HOSTS.includes(url.hostname);
    }, "Link to the union's own page over https"),
    publishedOn: isoDate,
    status: z.enum(["proposed", "approved"]),
    /** The id of an older update this one replaces. */
    supersedes: z.string().regex(UPDATE_ID).optional(),
  })
  .strict()
  .superRefine((u, ctx) => {
    if (!u.id.startsWith(`${u.universityId}.${u.publishedOn}.`)) ctx.addIssue({ code: "custom", path: ["id"], message: "Start the id with the union and the published date" });
    if (u.processId && !u.processId.startsWith(`${u.universityId}.`)) ctx.addIssue({ code: "custom", path: ["processId"], message: "Use a process from the same union" });
    if (u.appliesFrom && u.appliesTo && u.appliesTo < u.appliesFrom) ctx.addIssue({ code: "custom", path: ["appliesTo"], message: "The last day is before the first" });
    if (u.appliesTo && !u.appliesFrom) ctx.addIssue({ code: "custom", path: ["appliesFrom"], message: "A last day needs a first day" });
  });
export type UnionUpdate = z.infer<typeof UnionUpdateSchema>;

export const UnionUpdateFileSchema = z.object({ updates: z.array(UnionUpdateSchema) }).strict();

/** Adding a union's updates is one JSON file plus one line here. */
export const UNION_UPDATES: readonly UnionUpdate[] = [...UnionUpdateFileSchema.parse(imperial).updates];

/** How long an update with no dates of its own stays on show. */
export const UNDATED_UPDATE_DAYS = 28;

/** The last day an update still matters. */
export const lastDayOf = (u: UnionUpdate): string =>
  [u.appliesTo, u.appliesFrom, u.dueBy].filter((d): d is string => d !== null).sort().at(-1) ?? addDays(u.publishedOn, UNDATED_UPDATE_DAYS);

/** Approved updates that no newer approved update replaces. Proposed ones are never read by the app. */
export function standingUpdates(universityId: string, all: readonly UnionUpdate[] = UNION_UPDATES): UnionUpdate[] {
  const approved = all.filter((u) => u.universityId === universityId && u.status === "approved");
  const replaced = new Set(approved.map((u) => u.supersedes).filter((id): id is string => id !== undefined));
  return approved.filter((u) => !replaced.has(u.id));
}

/** What the union has said that still applies today, newest first. Pass a process to see only its own. */
export function currentUpdates(universityId: string, todayIso: string, processId?: string, all: readonly UnionUpdate[] = UNION_UPDATES): UnionUpdate[] {
  return standingUpdates(universityId, all)
    .filter((u) => lastDayOf(u) >= todayIso && (processId === undefined || u.processId === processId))
    .sort((a, b) => b.publishedOn.localeCompare(a.publishedOn) || a.id.localeCompare(b.id));
}

export interface UpdateCutoff {
  from: string;
  to: string;
  dueBy: string;
  label: string;
}

/** Dated cut-offs the union announced for one process: "for activity in this window, submit by this day". */
export function updateCutoffs(processId: string, all: readonly UnionUpdate[] = UNION_UPDATES): UpdateCutoff[] {
  return standingUpdates(processId.split(".")[0], all).flatMap((u) =>
    u.processId === processId && u.kind === "deadline" && u.appliesFrom && u.appliesTo && u.dueBy
      ? [{ from: u.appliesFrom, to: u.appliesTo, dueBy: u.dueBy, label: u.title }]
      : [],
  );
}

/**
 * Days the whole union is closed, from approved closure announcements that name no single process.
 * Working-day counts leave these out, like the closures written into the rulebook.
 */
export function updateClosures(universityId: string, all: readonly UnionUpdate[] = UNION_UPDATES): Array<{ from: string; to: string; label: string }> {
  return standingUpdates(universityId, all).flatMap((u) =>
    u.kind === "closure" && u.processId === null && u.appliesFrom && u.appliesTo ? [{ from: u.appliesFrom, to: u.appliesTo, label: u.title }] : [],
  );
}

/** The cut-off for a date: the earliest one whose window holds it. */
export function cutoffFor<T extends { from: string; to: string; dueBy: string }>(cutoffs: readonly T[] | undefined, dateIso: string): T | undefined {
  return (cutoffs ?? []).filter((c) => dateIso >= c.from && dateIso <= c.to).sort((a, b) => a.dueBy.localeCompare(b.dueBy))[0];
}

/**
 * The academic year each union's standing rules were last read against. On 1 August the app says so
 * until someone re-reads the union's pages for the new year and changes the year here.
 */
export const RULES_CHECKED_FOR: Readonly<Record<string, string>> = { imperial: "2026/27" };

/** The year the rules were checked for, when that is not the year `todayIso` falls in. */
export function rulesAwaitingCheck(universityId: string, todayIso: string): { checkedFor: string; current: string } | null {
  const checkedFor = RULES_CHECKED_FOR[universityId];
  const current = academicYearOf(todayIso);
  return checkedFor && checkedFor !== current ? { checkedFor, current } : null;
}
