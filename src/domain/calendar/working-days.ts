import { BANK_HOLIDAYS_ENGLAND_WALES, BANK_HOLIDAY_COVERAGE } from "./bank-holidays";

/** Inclusive ISO date range, e.g. a university closure. */
export interface DateRange {
  from: string;
  to: string;
  label: string;
}

export interface WorkingCalendar {
  /** Days the union office is closed in addition to weekends and bank holidays. */
  closures: readonly DateRange[];
}

export const NO_CLOSURES: WorkingCalendar = { closures: [] };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function assertIso(iso: string): void {
  if (!isIsoDate(iso)) throw new RangeError(`Invalid ISO date: ${iso}`);
}

export function addDays(iso: string, days: number): string {
  assertIso(iso);
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const isWeekend = (iso: string): boolean => {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
};

export const isBankHoliday = (iso: string): boolean => iso in BANK_HOLIDAYS_ENGLAND_WALES;

export const closureOn = (iso: string, cal: WorkingCalendar): DateRange | undefined =>
  cal.closures.find((c) => iso >= c.from && iso <= c.to);

export function isWorkingDay(iso: string, cal: WorkingCalendar = NO_CLOSURES): boolean {
  assertIso(iso);
  return !isWeekend(iso) && !isBankHoliday(iso) && !closureOn(iso, cal);
}

/** True when every day in [from, to] falls inside the verified bank-holiday table. */
export const isCovered = (from: string, to: string): boolean =>
  from >= BANK_HOLIDAY_COVERAGE.from && to <= BANK_HOLIDAY_COVERAGE.to;

/**
 * Latest date that leaves `days` full working days before `eventIso`.
 * The event day itself never counts. `days = 0` returns the event date.
 */
export function subtractWorkingDays(eventIso: string, days: number, cal: WorkingCalendar = NO_CLOSURES): string {
  assertIso(eventIso);
  if (!Number.isInteger(days) || days < 0) throw new RangeError(`days must be a non-negative integer: ${days}`);
  let cursor = eventIso;
  let remaining = days;
  while (remaining > 0) {
    cursor = addDays(cursor, -1);
    if (isWorkingDay(cursor, cal)) remaining -= 1;
  }
  return cursor;
}

/** The last working day on or before a date. */
export function lastWorkingDay(iso: string, cal: WorkingCalendar = NO_CLOSURES): string {
  assertIso(iso);
  let cursor = iso;
  while (!isWorkingDay(cursor, cal)) cursor = addDays(cursor, -1);
  return cursor;
}

/**
 * Last day to submit something that needs `days` working days' notice before `dateIso`.
 * Counted back from the last working day on or before the date, so a weekend event still gets the
 * full notice: addWorkingDays(result, days) <= dateIso. Event plans and tracked requests both use it.
 */
export function workingDayDeadline(dateIso: string, days: number, cal: WorkingCalendar = NO_CLOSURES): string {
  return subtractWorkingDays(lastWorkingDay(dateIso, cal), days, cal);
}

/**
 * Working days in [from, to): `from` counts, `to` does not. Negative when `to` is before `from`.
 * Inverse of subtractWorkingDays: workingDaysBetween(subtractWorkingDays(d, n), d) === n.
 */
export function workingDaysBetween(fromIso: string, toIso: string, cal: WorkingCalendar = NO_CLOSURES): number {
  assertIso(fromIso);
  assertIso(toIso);
  if (fromIso === toIso) return 0;
  const sign = fromIso < toIso ? 1 : -1;
  const [start, end] = sign === 1 ? [fromIso, toIso] : [toIso, fromIso];
  let count = 0;
  for (let cursor = start; cursor < end; cursor = addDays(cursor, 1)) {
    if (isWorkingDay(cursor, cal)) count += 1;
  }
  return count * sign;
}

/**
 * The working day `days` working days after `fromIso`. `fromIso` itself never counts, so a request
 * sent on Monday with a 5 working day turnaround is due the following Monday.
 */
export function addWorkingDays(fromIso: string, days: number, cal: WorkingCalendar = NO_CLOSURES): string {
  assertIso(fromIso);
  if (!Number.isInteger(days) || days < 0) throw new RangeError(`days must be a non-negative integer: ${days}`);
  let cursor = fromIso;
  let remaining = days;
  while (remaining > 0) {
    cursor = addDays(cursor, 1);
    if (isWorkingDay(cursor, cal)) remaining -= 1;
  }
  return cursor;
}

export interface CalendarLead {
  count: number;
  unit: "weeks" | "months";
}

/**
 * Latest working day at least `lead` before `eventIso`, for lead times published as "3 weeks" or
 * "2 months". Months clamp to the end of a shorter month (31 March less 1 month is 28 February).
 */
export function subtractCalendarLead(eventIso: string, lead: CalendarLead, cal: WorkingCalendar = NO_CLOSURES): string {
  assertIso(eventIso);
  if (!Number.isInteger(lead.count) || lead.count < 0) throw new RangeError(`lead must be a non-negative integer: ${lead.count}`);
  let cursor: string;
  if (lead.unit === "weeks") {
    cursor = addDays(eventIso, -7 * lead.count);
  } else {
    const [y, m, d] = eventIso.split("-").map(Number) as [number, number, number];
    const first = new Date(Date.UTC(y, m - 1 - lead.count, 1));
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(d, lastDay));
    cursor = first.toISOString().slice(0, 10);
  }
  while (!isWorkingDay(cursor, cal)) cursor = addDays(cursor, -1);
  return cursor;
}
