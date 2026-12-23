import "server-only";
import { planContentSchema } from "@/domain/event";
import { dueReminders, type DueReminder, type ReminderStage } from "@/domain/plan-eval";
import { formatLongDate } from "@/domain/rules/presets";
import { siteUrl } from "@/site";
import { adminClient, ConfigError } from "./db/admin";
import { sendEmail } from "./email/provider";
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
