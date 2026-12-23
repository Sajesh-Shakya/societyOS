import { summariseBudget } from "./budget";
import type { ChecklistEntry, ChecklistStatus, PlanContent } from "./event";
import { normaliseFacts } from "./extraction";
import { evaluate } from "./rules/evaluate";
import type { Evaluation, Requirement } from "./rules/types";

export type Checklist = Record<string, ChecklistEntry>;

export const isOutstanding = (checklist: Checklist, requirementId: string): boolean => {
  const status = checklist[requirementId]?.status ?? "todo";
  return status !== "submitted" && status !== "approved";
};

/**
 * Evaluates a whole plan the way the workspace shows it: checklist progress applied, and thresholds
 * tested against the itemised costs once there are any. Null when the facts cannot be evaluated.
 */
export function evaluatePlan(content: PlanContent, checklist: Checklist, today: string): Evaluation | null {
  const statuses: Record<string, ChecklistStatus> = {};
  for (const [id, entry] of Object.entries(checklist)) statuses[id] = entry.status;
  const hasCosts = content.budgetItems.some((i) => i.kind === "expense");
  const spend = summariseBudget(content.budgetItems, content.facts.headcount).expenses;
  try {
    return evaluate(normaliseFacts(content.facts), { today, statuses, ...(hasCosts ? { spendGbp: spend } : {}) });
  } catch {
    return null;
  }
}

export const REMINDER_STAGES = ["7d", "3d", "1d", "overdue"] as const;
export type ReminderStage = (typeof REMINDER_STAGES)[number];

const daysBetween = (fromIso: string, toIso: string): number =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);

/** The tightest stage a due date has reached, so a missed cron run still sends the next reminder. */
export function reminderStage(dueDate: string, today: string): ReminderStage | null {
  const days = daysBetween(today, dueDate);
  if (days < 0) return "overdue";
  if (days <= 1) return "1d";
  if (days <= 3) return "3d";
  if (days <= 7) return "7d";
  return null;
}

export interface DueReminder {
  requirement: Requirement;
  stage: ReminderStage;
}

/** Outstanding requirements that have reached a reminder stage. Events already held are skipped. */
export function dueReminders(content: PlanContent, checklist: Checklist, today: string): DueReminder[] {
  const { eventDate } = content.facts;
  if (!eventDate || eventDate < today) return [];
  const evaluation = evaluatePlan(content, checklist, today);
  if (!evaluation) return [];
  const due: DueReminder[] = [];
  for (const requirement of evaluation.requirements) {
    if (!requirement.dueDate || !isOutstanding(checklist, requirement.id)) continue;
    const stage = reminderStage(requirement.dueDate, today);
    if (stage) due.push({ requirement, stage });
  }
  return due;
}
