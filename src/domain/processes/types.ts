import type { CalendarLead } from "../calendar/working-days";
import type { Confidence, Source } from "../rules/types";

export const PROCESS_AREAS = ["events", "money", "committee"] as const;
export type ProcessArea = (typeof PROCESS_AREAS)[number];
export const PROCESS_AREA_LABEL: Record<ProcessArea, string> = {
  events: "Events and trips",
  money: "Money",
  committee: "Committee and yearly admin",
};

/** How far ahead of the date it is needed a request has to be in. */
export type ProcessLead = { workingDays: number } | { calendar: CalendarLead };

/**
 * One union process a committee has to follow. Society OS prepares and tracks it; a committee member
 * always submits it themselves in the union's own system.
 */
export interface ProcessCutoff {
  from: string;
  to: string;
  dueBy: string;
  label: string;
}

export interface LeadVariant {
  id: string;
  label: string;
  lead: ProcessLead;
}

export interface ProcessDefinition {
  /** Stable id, e.g. "imperial.room-booking". Saved requests and reminders key on it. */
  id: string;
  universityId: string;
  area: ProcessArea;
  title: string;
  /** One sentence: when a committee needs this. */
  summary: string;
  /** Where the committee member submits it, e.g. "Committee Admin Form". */
  system: string;
  /** Public page for the form or guidance. Only ever a constant from this repository. */
  submitUrl?: string;
  whoSubmits: string;
  /** The union's published timing, in words. */
  timing: string;
  lead?: ProcessLead;
  /** Cases the union gives a longer lead time for. A request picks one; `lead` applies otherwise. */
  leadVariants?: readonly LeadVariant[];
  /** Dated cut-offs the union publishes: for a needed-by date in the window, `dueBy` wins when it is earlier. */
  cutoffs?: readonly ProcessCutoff[];
  /** Working days the union says it takes to answer once submitted. */
  responseWorkingDays?: number;
  steps: readonly string[];
  /** Things that get a request sent back or refused. */
  watchOuts?: readonly string[];
  /** What is still owed after approval, e.g. a trip report. */
  followUps?: readonly string[];
  confidence: Confidence;
  sources: readonly Source[];
}

export interface KeyDate {
  id: string;
  universityId: string;
  /** ISO date the committee has to act by, or the first day of a window. */
  date: string;
  /** Last day of a window, when the union publishes one. */
  endDate?: string;
  title: string;
  action: string;
  processId?: string;
  /** Dates that share a cycle are one piece of work, such as an election's nominations and voting. */
  cycle?: string;
  confidence: Confidence;
  source: Source;
}
