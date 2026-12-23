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
  /** The day the request belongs to: its needed-by date, or the day it was created. */
  on: string;
}

export interface YearItem {
  keyDate: KeyDate;
  state: YearItemState;
  /** The society's request for this process, when it has one. */
  requestId: string | null;
}

export interface YearPlan {
  year: AcademicYear;
  items: YearItem[];
  /** Yearly jobs the Union sets no single date for. */
  anyTime: Array<{ process: ProcessDefinition; why: string; requestId: string | null; done: boolean }>;
  /** True when the Union's dates for this committee year are not in Society OS yet. */
  datesMissing: boolean;
}

export const YEAR_DUE_SOON_DAYS = 14;

/** Jobs every committee repeats each year that have no single published date. */
const ANY_TIME: ReadonlyArray<{ processId: string; why: string }> = [
  { processId: "imperial.training", why: "Each new officer completes their training before they can use eActivities fully." },
  { processId: "imperial.minibus-driver", why: "Drivers are approved each year before anyone books a minibus." },
  { processId: "imperial.space-access", why: "Door and storage access is requested again for the new committee." },
];

const DONE: readonly RequestStatus[] = ["approved", "closed"];

/**
 * Pure: the committee year as a list of the Union's dates, each marked against what the society is
 * already tracking. Without `tracked` (the public page) a past date is just "passed": only a signed-in
 * society can be told it missed something.
 */
export function yearPlan(universityId: string, todayIso: string, tracked?: readonly TrackedSummary[]): YearPlan {
  const year = academicYear(todayIso);
  const soon = addDays(todayIso, YEAR_DUE_SOON_DAYS);
  const find = (processId: string | undefined) => {
    // Last year's approved request says nothing about this year: most of these are redone every year.
    const all = (tracked ?? []).filter(
      (t) => t.processId === processId && t.status !== "rejected" && t.on >= year.start && t.on <= year.end,
    );
    // A finished request counts first; otherwise the one still moving.
    return all.find((t) => DONE.includes(t.status)) ?? all[0] ?? null;
  };
  const items = KEY_DATES.filter((k) => k.universityId === universityId && k.date >= year.start && k.date <= year.end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((keyDate): YearItem => {
      const request = find(keyDate.processId);
      const last = keyDate.endDate ?? keyDate.date;
      const state: YearItemState =
        request && DONE.includes(request.status)
          ? "done"
          : request
            ? "tracked"
            : last < todayIso
              ? tracked ? "missed" : "passed"
              : keyDate.date <= soon
                ? "due-soon"
                : "upcoming";
      return { keyDate, state, requestId: request?.id ?? null };
    });
  const anyTime = ANY_TIME.flatMap(({ processId, why }) => {
    const process = getProcess(processId);
    if (!process || process.universityId !== universityId) return [];
    const request = find(processId);
    return [{ process, why, requestId: request?.id ?? null, done: Boolean(request && DONE.includes(request.status)) }];
  });
  return { year, items, anyTime, datesMissing: items.length === 0 };
}

/** Pure: items the committee should look at now: missed, or coming up soon, and not already tracked. */
export const yearAttention = (plan: YearPlan): YearItem[] => plan.items.filter((i) => i.state === "missed" || i.state === "due-soon");
