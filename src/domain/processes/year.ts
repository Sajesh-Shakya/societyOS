import { addDays, isIsoDate } from "../calendar/working-days";
import { getProcess, KEY_DATES } from "./registry";
import type { RequestStatus } from "./request";
import type { KeyDate, ProcessDefinition } from "./types";

export interface AcademicYear {
  /** "2026/27" */
  label: string;
  /** 1 August: the day a committee takes office. */
  start: string;
  /** 31 July the following year. */
  end: string;
}

/** Pure: the committee year a date falls in. Committees take office on 1 August. */
export function academicYear(iso: string): AcademicYear {
  if (!isIsoDate(iso)) throw new RangeError(`Invalid ISO date: ${iso}`);
  const year = Number(iso.slice(0, 4));
  const first = iso.slice(5) >= "08-01" ? year : year - 1;
  return { label: `${first}/${String((first + 1) % 100).padStart(2, "0")}`, start: `${first}-08-01`, end: `${first + 1}-07-31` };
}

export type YearItemState = "done" | "tracked" | "missed" | "due-soon" | "upcoming" | "passed";

export const YEAR_STATE_LABEL: Record<YearItemState, string> = {
  done: "Done",
  tracked: "In progress",
  missed: "Date passed, nothing tracked",
  "due-soon": "Coming up soon",
  upcoming: "Later this year",
  passed: "Date passed",
};

export interface TrackedSummary {
  id: string;
  processId: string;
  status: RequestStatus;
  /** The day the request belongs to: its needed-by date, else the day it was submitted, else the day it was created. */
  on: string;
  /** Set when the request has no needed-by date, so `on` only says when it was made, not which deadline it is for. */
  undated?: boolean;
}

export const trackedDay = (r: { neededBy?: string | null; submittedOn?: string | null; createdOn: string }): Pick<TrackedSummary, "on" | "undated"> =>
  r.neededBy ? { on: r.neededBy } : { on: r.submittedOn ?? r.createdOn, undated: true };

export interface YearItem {
  keyDate: KeyDate;
  state: YearItemState;
  /** The society's request for this process, when it has one. */
  requestId: string | null;
}

export interface YearPlan {
  universityId: string;
  year: AcademicYear;
  items: YearItem[];
  /** Yearly jobs the Union sets no single date for. */
  anyTime: Array<{ process: ProcessDefinition; why: string; requestId: string | null; done: boolean }>;
  /** True when the Union's dates for this committee year are not in Society OS yet. */
  datesMissing: boolean;
  /** Requests with no needed-by date for a process with several deadlines this year: the committee has to say which. */
  needDeadline: Array<{ requestId: string; process: ProcessDefinition }>;
}

export const YEAR_DUE_SOON_DAYS = 14;
/** Deadlines of one process this close together are one round of several funds. */
const SAME_ROUND_DAYS = 30;

/** Jobs every committee has to keep in date that have no single published date. */
const ANY_TIME: ReadonlyArray<{ processId: string; why: string; validYears: number }> = [
  { processId: "imperial.training", why: "Each new officer completes their training before they can use eActivities fully.", validYears: 1 },
  {
    processId: "imperial.minibus-driver",
    why: "A driver's approval lasts three years from their practical test. Check each driver is still in date before anyone books a minibus.",
    validYears: 3,
  },
  { processId: "imperial.space-access", why: "Door and storage access is requested again for the new committee.", validYears: 1 },
];

const DONE: readonly RequestStatus[] = ["approved", "closed"];
const lastDay = (k: KeyDate): string => k.endDate ?? k.date;
/** Dates the Union runs as one cycle, such as nominations then voting, are covered by one request. */
const coverKey = (k: KeyDate): string => k.cycle ?? k.id;
// A finished request counts first; otherwise the one still moving.
const best = (all: readonly TrackedSummary[]): TrackedSummary | null => all.find((t) => DONE.includes(t.status)) ?? all[0] ?? null;

/**
 * Pure: the committee year as a list of the Union's dates, each marked against what the society is
 * already tracking. Without `tracked` (the public page) a past date is just "passed": only a signed-in
 * society can be told it missed something.
 *
 * A request covers one deadline, not every deadline of its process: the one it is dated for, or else the
 * first that had not closed on its date. One made after the last deadline covers none. An approved
 * round-one grant leaves round two open. A request with no date is only matched when its process has
 * one deadline this year; otherwise it is listed in `needDeadline` for the committee to date.
 */
export function yearPlan(universityId: string, todayIso: string, tracked?: readonly TrackedSummary[]): YearPlan {
  const year = academicYear(todayIso);
  const soon = addDays(todayIso, YEAR_DUE_SOON_DAYS);
  const live = (tracked ?? []).filter((t) => t.status !== "rejected");
  const keyDates = KEY_DATES.filter((k) => k.universityId === universityId && k.date >= year.start && k.date <= year.end).sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const covering = new Map<string, TrackedSummary[]>();
  const needDeadline: YearPlan["needDeadline"] = [];
  // Last year's request says nothing about this year's deadlines.
  for (const t of live.filter((r) => r.on >= year.start && r.on <= year.end)) {
    const own = keyDates.filter((k) => k.processId === t.processId);
    if (t.undated) {
      // With no date, a request is only matched when its process has one deadline this year; sent after
      // it closed, it matches none. With several, guessing credits the wrong round or fund, so it asks.
      const rounds = new Set(own.map(coverKey));
      const only = own.find((k) => lastDay(k) >= t.on);
      if (rounds.size === 1 && only) covering.set(coverKey(only), [...(covering.get(coverKey(only)) ?? []), t]);
      const process = rounds.size > 1 ? getProcess(t.processId) : undefined;
      if (process) needDeadline.push({ requestId: t.id, process });
      continue;
    }
    const open = own.filter((k) => lastDay(k) >= t.on);
    // A request dated for a deadline covers it. Otherwise it is the next one to close, unless another
    // fund closes in the same round: then nothing says which it is for, and neither is credited.
    const next = open[0];
    const rivals = next ? open.some((k) => coverKey(k) !== coverKey(next) && lastDay(k) <= addDays(lastDay(next), SAME_ROUND_DAYS)) : false;
    const target = open.find((k) => lastDay(k) === t.on) ?? (rivals ? undefined : next);
    if (target) covering.set(coverKey(target), [...(covering.get(coverKey(target)) ?? []), t]);
  }
  const items = keyDates.map((keyDate): YearItem => {
    const request = best(covering.get(coverKey(keyDate)) ?? []);
    const state: YearItemState =
      request && DONE.includes(request.status)
        ? "done"
        : request
          ? "tracked"
          : lastDay(keyDate) < todayIso
            ? tracked ? "missed" : "passed"
            : keyDate.date <= soon
              ? "due-soon"
              : "upcoming";
    return { keyDate, state, requestId: request?.id ?? null };
  });
  const anyTime = ANY_TIME.flatMap(({ processId, why, validYears }) => {
    const process = getProcess(processId);
    if (!process || process.universityId !== universityId) return [];
    // Something that stays valid for several years still counts if it was done in an earlier one.
    const from = `${Number(year.start.slice(0, 4)) - (validYears - 1)}${year.start.slice(4)}`;
    const request = best(live.filter((t) => t.processId === processId && t.on >= from && t.on <= year.end));
    return [{ process, why, requestId: request?.id ?? null, done: Boolean(request && DONE.includes(request.status)) }];
  });
  return { universityId, year, items, anyTime, datesMissing: items.length === 0, needDeadline };
}

/** Pure: the deadline a new request for this date starts with. A day the Union has not confirmed is not handed on to be reminded about. */
export const trackingDate = (k: KeyDate): string | null => (k.confidence === "policy-check" ? null : lastDay(k));

/** Pure: items the committee should look at now: missed, or coming up soon, and not already tracked. */
export const yearAttention = (plan: YearPlan): YearItem[] => plan.items.filter((i) => i.state === "missed" || i.state === "due-soon");
