import "server-only";
import { planContentSchema } from "@/domain/event";
import { dueReminders, type DueReminder, type ReminderStage } from "@/domain/plan-eval";
import { getProcess } from "@/domain/processes/registry";
import { requestReminder, trackRequest, type RequestReminderStage, type RequestTracking } from "@/domain/processes/request";
import { formatLongDate } from "@/domain/rules/presets";
import { getRulebook } from "@/domain/rules/registry";
import { siteUrl } from "@/site";
import { adminClient, ConfigError } from "./db/admin";
import { sendEmail } from "./email/provider";
import { toRequest } from "./store/requests";
import { checklistSchema } from "./store/workspace";

const STAGE_TEXT: Record<ReminderStage, string> = {
  "7d": "due within a week",
  "3d": "due within 3 days",
  "1d": "due now",
  overdue: "overdue",
};

export function reminderEmail(title: string, societyName: string, due: readonly DueReminder[], link: string) {
  const lines = due.map(
    ({ requirement: r, stage }) => `- ${r.title} (${r.system}): ${STAGE_TEXT[stage]}, by ${formatLongDate(r.dueDate!)}`,
  );
  const worst = due.some((d) => d.stage === "overdue") ? "overdue" : "due soon";
  return {
    subject: `${title}: ${due.length === 1 ? due[0].requirement.title : `${due.length} submissions`} ${worst}`,
    text: [
      `${societyName}: "${title}" has submissions that are not marked as submitted.`,
      "",
      ...lines,
      "",
      `Open the plan: ${link}`,
      "",
      "Mark a submission as submitted in the plan to stop reminders for it.",
    ].join("\n"),
  };
}

export interface ReminderRun {
  events: number;
  emails: number;
  failed: number;
}

/**
 * Daily job: emails owners and committee about outstanding submissions, once per requirement per
 * stage. Runs with the service role because it reads every society; it only ever sends to members
 * of the event's own society.
 */
export async function runReminders(today: string): Promise<ReminderRun> {
  const db = adminClient();
  if (!db) throw new ConfigError("Supabase is not configured.");
  const run: ReminderRun = { events: 0, emails: 0, failed: 0 };

  const { data: events, error } = await db
    .from("events")
    .select("id, society_id, content, checklist, societies (name)")
    .eq("is_demo", false)
    .gte("event_date", today)
    .order("event_date")
    .limit(2000);
  if (error) throw new Error(`Could not load events (${error.code})`);

  for (const row of events ?? []) {
    const content = planContentSchema.safeParse(row.content);
    if (!content.success) continue;
    const checklist = checklistSchema.safeParse(row.checklist);
    const due = dueReminders(content.data, checklist.success ? checklist.data : {}, today);
    if (due.length === 0) continue;

    // Claiming the rows first means two overlapping runs cannot both send.
    const claims = due.map((d) => ({ event_id: row.id, requirement_id: d.requirement.id, stage: d.stage, due_date: d.requirement.dueDate }));
    const { data: claimed, error: claimError } = await db
      .from("reminder_log")
      .upsert(claims, { onConflict: "event_id,requirement_id,stage,due_date", ignoreDuplicates: true })
      .select("requirement_id, stage, due_date");
    if (claimError) {
      run.failed += 1;
      continue;
    }
    const fresh = due.filter((d) => (claimed ?? []).some((c) => c.requirement_id === d.requirement.id && c.stage === d.stage && c.due_date === d.requirement.dueDate));
    if (fresh.length === 0) continue;
    run.events += 1;

    const { data: members } = await db
      .from("society_members")
      .select("user_id")
      .eq("society_id", row.society_id)
      .in("role", ["owner", "committee"]);
    const { data: profiles } = await db
      .from("profiles")
      .select("email")
      .in("id", (members ?? []).map((m) => m.user_id as string));
    const society = Array.isArray(row.societies) ? row.societies[0] : row.societies;
    const message = reminderEmail(
      content.data.facts.title,
      (society as { name?: string } | null)?.name ?? "Your society",
      fresh,
      `${siteUrl()}/app/s/${row.society_id}/events/${row.id}`,
    );
    const results = await Promise.allSettled(
      (profiles ?? []).filter((p) => p.email).map((p) => sendEmail({ to: p.email as string, kind: "reminder", ...message })),
    );
    const sent = results.filter((r) => r.status === "fulfilled").length;
    run.emails += sent;
    if (sent === 0) {
      // Nobody was told, so release the claim and let tomorrow's run try again.
      run.failed += 1;
      for (const c of fresh) {
        await db.from("reminder_log").delete().eq("event_id", row.id).eq("requirement_id", c.requirement.id).eq("stage", c.stage).eq("due_date", c.requirement.dueDate!);
      }
    }
  }
  return run;
}

const REQUEST_STAGE_TEXT: Record<RequestReminderStage, string> = {
  "7d": "is due to be submitted within a week",
  "3d": "is due to be submitted within 3 days",
  "1d": "is due to be submitted now",
  overdue: "is past its submit-by date",
  chase: "has had no answer within the union's response time",
};

export function requestReminderEmail(
  request: { title: string; processTitle: string; system: string },
  societyName: string,
  stage: RequestReminderStage,
  dueDate: string,
  next: string,
  link: string,
) {
  return {
    subject: `${request.title}: ${stage === "chase" ? "chase the union" : stage === "overdue" ? "overdue" : "submit soon"}`,
    text: [
      `${societyName}: "${request.title}" (${request.processTitle}) ${REQUEST_STAGE_TEXT[stage]}.`,
      "",
      stage === "chase" ? `An answer was expected by ${formatLongDate(dueDate)}.` : `Submit by ${formatLongDate(dueDate)} in ${request.system}.`,
      next,
      "",
      `Open the request: ${link}`,
      "",
      "Society OS does not submit anything for you. Update the request's status to stop reminders for it.",
    ].join("\n"),
  };
}

export interface RequestReminderRun {
  requests: number;
  emails: number;
  failed: number;
}

const REQUEST_PAGE = 1000;

/** Daily job for tracked union requests: same claim-then-send pattern as event reminders. */
export async function runRequestReminders(today: string): Promise<RequestReminderRun> {
  const db = adminClient();
  if (!db) throw new ConfigError("Supabase is not configured.");
  const run: RequestReminderRun = { requests: 0, emails: 0, failed: 0 };

  // Every open request is read, a page at a time, so old ones never crowd out new ones.
  const rows: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += REQUEST_PAGE) {
    const { data, error } = await db
      .from("requests")
      .select("id, society_id, process_id, title, needed_by, variant, status, submitted_on, reference, notes, societies (name)")
      .in("status", ["preparing", "submitted"])
      .order("created_at")
      .order("id")
      .range(from, from + REQUEST_PAGE - 1);
    if (error) throw new Error(`Could not load requests (${error.code})`);
    rows.push(...(data ?? []));
    if ((data ?? []).length < REQUEST_PAGE) break;
  }

  for (const row of rows) {
    const request = toRequest(row);
    const process = request && getProcess(request.processId);
    if (!request || !process) continue;
    let tracking: RequestTracking;
    let due: ReturnType<typeof requestReminder>;
    try {
      // One request with dates the calendar cannot handle must not stop everyone else's reminders.
      tracking = trackRequest(process, request, today, getRulebook(process.universityId)?.calendar);
      due = requestReminder(tracking, today);
    } catch {
      run.failed += 1;
      continue;
    }
    if (!due) continue;

    const claim = { request_id: request.id, stage: due.stage, due_date: due.dueDate };
    const { data: claimed, error: claimError } = await db
      .from("request_reminder_log")
      .upsert([claim], { onConflict: "request_id,stage,due_date", ignoreDuplicates: true })
      .select("request_id");
    if (claimError) {
      run.failed += 1;
      continue;
    }
    if ((claimed ?? []).length === 0) continue;
    run.requests += 1;

    const { data: members } = await db
      .from("society_members")
      .select("user_id")
      .eq("society_id", request.societyId)
      .in("role", ["owner", "committee"]);
    const { data: profiles } = await db
      .from("profiles")
      .select("email")
      .in("id", (members ?? []).map((m) => m.user_id as string));
    const society = Array.isArray(row.societies) ? row.societies[0] : row.societies;
    const message = requestReminderEmail(
      { title: request.title, processTitle: process.title, system: process.system },
      (society as { name?: string } | null)?.name ?? "Your society",
      due.stage,
      due.dueDate,
      tracking.next,
      `${siteUrl()}/app/s/${request.societyId}/requests/${request.id}`,
    );
    const results = await Promise.allSettled(
      (profiles ?? []).filter((p) => p.email).map((p) => sendEmail({ to: p.email as string, kind: "reminder", ...message })),
    );
    const sent = results.filter((r) => r.status === "fulfilled").length;
    run.emails += sent;
    if (sent === 0) {
      run.failed += 1;
      await db.from("request_reminder_log").delete().eq("request_id", request.id).eq("stage", due.stage).eq("due_date", due.dueDate);
    }
  }
  return run;
}
