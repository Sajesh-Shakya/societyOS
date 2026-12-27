import { z } from "zod";
import {
  addDays,
  addWorkingDays,
  isIsoDate,
  lastWorkingDay,
  NO_CLOSURES,
  subtractCalendarLead,
  workingDayDeadline,
  workingDaysBetween,
  type WorkingCalendar,
} from "../calendar/working-days";
import { cutoffFor } from "../union-updates";
import { getProcess, PROCESS_ID } from "./registry";
import type { ProcessDefinition, ProcessLead } from "./types";

export const REQUEST_STATUSES = ["preparing", "submitted", "changes_requested", "approved", "rejected", "closed"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  preparing: "Preparing",
  submitted: "Submitted",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  closed: "Closed",
};

/** Keeps date maths inside the years the calendar can work with. */
const inRange = (iso: string): boolean => iso >= "2020-01-01" && iso <= "2100-12-31";
export const IsoDateSchema = z.string().refine((v) => isIsoDate(v) && inRange(v), "Use a real date between 2020 and 2100");
const optionalDate = z.union([IsoDateSchema, z.literal(""), z.null()]).transform((v) => v || null);

/** A request a society is preparing or has sent. A committee member submits it; this only tracks it. */
export const RequestInputSchema = z
  .object({
    processId: z
      .string()
      .regex(PROCESS_ID)
      .refine((id) => getProcess(id) !== undefined, "Unknown process"),
    title: z.string().trim().min(1, "Give the request a name").max(120),
    /** The date the room, money or approval is needed for. */
    neededBy: optionalDate,
    /** A LeadVariant id when one of the union's longer lead times applies; empty for the usual one. */
    variant: z.string().max(40).default(""),
    status: z.enum(REQUEST_STATUSES),
    /** The day a committee member sent it. */
    submittedOn: optionalDate,
    /** The union's reference, e.g. a ticket or proposal number. */
    reference: z.string().trim().max(80).default(""),
    notes: z.string().trim().max(2000).default(""),
  })
  .superRefine((v, ctx) => {
    if (v.variant && !getProcess(v.processId)?.leadVariants?.some((x) => x.id === v.variant)) {
      ctx.addIssue({ code: "custom", path: ["variant"], message: "Choose a case from the list" });
    }
    if (v.status !== "preparing" && !v.submittedOn) {
      ctx.addIssue({ code: "custom", path: ["submittedOn"], message: "Add the date it was submitted" });
    }
    if (v.status === "preparing" && v.submittedOn) {
      ctx.addIssue({ code: "custom", path: ["status"], message: "A request with a submitted date is no longer being prepared" });
    }
  });
export type RequestInput = z.infer<typeof RequestInputSchema>;

/** Latest working day a request can go in and still meet the union's published lead time. */
export function submitByDate(lead: ProcessLead, neededBy: string, cal: WorkingCalendar = NO_CLOSURES): string {
  // The same count the event planner uses, so a plan and a tracked request never disagree.
  // A calendar deadline that falls on a closed day moves back to the working day before it.
  return "workingDays" in lead
    ? workingDayDeadline(neededBy, lead.workingDays, cal)
    : lastWorkingDay(subtractCalendarLead(neededBy, lead.calendar, cal), cal);
}

type Timed = Pick<ProcessDefinition, "lead" | "leadVariants" | "responseWorkingDays" | "cutoffs">;
type Led = Pick<ProcessDefinition, "lead" | "leadVariants" | "cutoffs">;

/**
 * The lead time a request counts back from. A chosen variant wins. Where the union publishes no lead
 * time the needed-by date is the deadline itself, as with a grant round: response times are targets
 * for the union, not a safe margin to plan a payment or approval around.
 */
export function leadFor(process: Led, variant = ""): ProcessLead {
  return (
    process.leadVariants?.find((v) => v.id === variant)?.lead ??
    process.lead ??
    { workingDays: 0 }
  );
}

/** Last day to submit for a needed-by date: the lead time, or a published cut-off when that is earlier. */
export function submitByFor(process: Led, neededBy: string, variant = "", cal: WorkingCalendar = NO_CLOSURES): string {
  const byLead = submitByDate(leadFor(process, variant), neededBy, cal);
  const cutoff = cutoffFor(process.cutoffs, neededBy);
  return cutoff && cutoff.dueBy < byLead ? cutoff.dueBy : byLead;
}

export type RequestState =
  | "no-date" // being prepared, nothing to count down to
  | "on-track"
  | "due-soon" // 5 working days or fewer to submit
  | "late" // the submit-by date has passed
  | "waiting" // submitted, inside the union's response time
  | "chase" // submitted, response time has passed
  | "act" // the union asked for changes
  | "done";

export interface RequestTracking {
  state: RequestState;
  /** Latest day to submit, when the process has a lead time and the request has a needed-by date. */
  submitBy: string | null;
  /** Day the union's published response time runs out. */
  respondBy: string | null;
  /** Working days from today to the date that matters now; negative once it has passed. */
  workingDaysLeft: number | null;
  /** One sentence telling the committee what to do next. */
  next: string;
}

export const DUE_SOON_WORKING_DAYS = 5;

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Pure: where a request stands today and what the committee should do next. */
export function trackRequest(
  process: Timed & Pick<ProcessDefinition, "system">,
  request: Pick<RequestInput, "status" | "neededBy" | "submittedOn"> & { variant?: string },
  todayIso: string,
  cal: WorkingCalendar = NO_CLOSURES,
): RequestTracking {
  const submitBy = request.neededBy ? submitByFor(process, request.neededBy, request.variant, cal) : null;
  const respondBy =
    request.submittedOn && process.responseWorkingDays !== undefined
      ? addWorkingDays(request.submittedOn, process.responseWorkingDays, cal)
      : null;

  switch (request.status) {
    case "approved":
    case "rejected":
    case "closed":
      return { state: "done", submitBy, respondBy, workingDaysLeft: null, next: request.status === "approved" ? "Approved. Keep the confirmation with your records." : "Nothing more to do." };
    case "changes_requested":
      return { state: "act", submitBy, respondBy, workingDaysLeft: null, next: "The union asked for changes. Make them and resubmit." };
    case "submitted": {
      if (!respondBy) return { state: "waiting", submitBy, respondBy, workingDaysLeft: null, next: "Submitted. The union does not publish a response time for this." };
      if (todayIso <= respondBy) {
        return { state: "waiting", submitBy, respondBy, workingDaysLeft: workingDaysBetween(todayIso, respondBy, cal), next: `Submitted. The union aims to answer by ${respondBy}.` };
      }
      // Working days that have fully passed since the response date: a weekend straight after it is not overdue yet.
      const overdue = workingDaysBetween(addDays(respondBy, 1), addDays(todayIso, 1), cal);
      return overdue === 0
        ? { state: "waiting", submitBy, respondBy, workingDaysLeft: 0, next: `Submitted. The union aims to answer by ${respondBy}.` }
        : { state: "chase", submitBy, respondBy, workingDaysLeft: -overdue, next: `No answer ${plural(overdue, "working day")} after the union's response time. Chase it with a ticket.` };
    }
    case "preparing": {
      if (!submitBy) {
        return { state: "no-date", submitBy, respondBy, workingDaysLeft: null, next: "Add the date you need this for to get a submit-by date." };
      }
      const left = workingDaysBetween(todayIso, submitBy, cal);
      if (left < 0) return { state: "late", submitBy, respondBy, workingDaysLeft: left, next: `The submit-by date was ${submitBy}. Submit now and tell the union it is late, or move the date.` };
      if (left <= DUE_SOON_WORKING_DAYS) return { state: "due-soon", submitBy, respondBy, workingDaysLeft: left, next: todayIso === submitBy ? "Submit today." : left === 0 ? `Submit on ${submitBy}, the next working day.` : `Submit within ${plural(left, "working day")}, by ${submitBy}.` };
      return { state: "on-track", submitBy, respondBy, workingDaysLeft: left, next: `Submit by ${submitBy}.` };
    }
  }
}

/** The date a request needs attention on, for sorting and reminders. */
export const attentionDate = (t: RequestTracking): string | null =>
  t.state === "waiting" || t.state === "chase" ? t.respondBy : t.state === "done" || t.state === "act" ? null : t.submitBy;

const STATE_ORDER: Record<RequestState, number> = { late: 0, chase: 1, act: 2, "due-soon": 3, "on-track": 4, waiting: 5, "no-date": 6, done: 7 };

/** Most urgent first; within a state, the earliest date first. */
export function compareTracking(a: RequestTracking, b: RequestTracking): number {
  return STATE_ORDER[a.state] - STATE_ORDER[b.state] || (attentionDate(a) ?? "9999").localeCompare(attentionDate(b) ?? "9999");
}

export type RequestReminderStage = "7d" | "3d" | "1d" | "overdue" | "chase";

const calendarDays = (fromIso: string, toIso: string): number =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);

/**
 * The reminder a request has reached today, if any: a countdown to the submit-by date while it is
 * being prepared, and one nudge to chase once the union's response time has passed.
 */
export function requestReminder(tracking: RequestTracking, todayIso: string): { stage: RequestReminderStage; dueDate: string } | null {
  if (tracking.state === "chase" && tracking.respondBy) return { stage: "chase", dueDate: tracking.respondBy };
  if (!tracking.submitBy || !["on-track", "due-soon", "late"].includes(tracking.state)) return null;
  const days = calendarDays(todayIso, tracking.submitBy);
  const stage = days < 0 ? "overdue" : days <= 1 ? "1d" : days <= 3 ? "3d" : days <= 7 ? "7d" : null;
  return stage ? { stage, dueDate: tracking.submitBy } : null;
}
