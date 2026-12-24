import { processesFor } from "../processes/registry";
import type { RequestTracking } from "../processes/request";
import type { YearPlan } from "../processes/year";
import { YEAR_STATE_LABEL } from "../processes/year";
import { formatLongDate } from "../rules/presets";
import { redactContacts } from "../redact";
import { mdCell } from "./markdown";

export interface HandoverInput {
  societyName: string;
  todayIso: string;
  plan: YearPlan;
  /** Requests that are not finished, with where each stands. */
  openRequests: ReadonlyArray<{ title: string; processTitle: string; reference: string; tracking: Pick<RequestTracking, "next"> }>;
  /** Saved events, soonest first. */
  events: ReadonlyArray<{ title: string; date: string | null }>;
}

/**
 * Pure: a handover document for the incoming committee, as Markdown. It holds what Society OS knows:
 * open requests, the year's dates and saved events. Logins, bank details and anything about named
 * people are deliberately left as headings for the outgoing committee to pass on in person.
 */
export function handoverMarkdown({ societyName, todayIso, plan, openRequests, events }: HandoverInput): string {
  // The handover process and its date belong to the society's own union: nothing here names one.
  const handover = processesFor(plan.universityId).find((p) => p.id.endsWith(".handover"));
  const takesOffice = plan.items.find((i) => handover && i.keyDate.processId === handover.id)?.keyDate.action;
  const out: string[] = [
    `# ${mdCell(societyName)}: handover`,
    "",
    `Prepared on ${formatLongDate(todayIso)} for the committee year ${plan.year.label}.${takesOffice ? ` ${mdCell(takesOffice)}` : ""}`,
    "",
    "## Still open with the Union",
    "",
  ];
  if (openRequests.length === 0) out.push("Nothing is open.");
  for (const r of openRequests) {
    out.push(`- **${mdCell(redactContacts(r.title))}** (${mdCell(r.processTitle)}${r.reference ? `, reference ${mdCell(r.reference)}` : ""}): ${mdCell(r.tracking.next)}`);
  }
  out.push("", "## This year's Union dates", "");
  if (plan.datesMissing) out.push("The Union's dates for this year are not in Society OS yet. Check the Union's website.");
  for (const { keyDate: k, state } of plan.items) {
    const when = k.endDate ? `${formatLongDate(k.date)} to ${formatLongDate(k.endDate)}` : formatLongDate(k.date);
    const check = k.confidence === "policy-check" ? " The Union has not published an exact day: confirm it with the Union." : "";
    out.push(`- ${when}: ${mdCell(k.title)}. ${YEAR_STATE_LABEL[state]}.${check}`);
  }
  out.push("", "## Every year, at any time", "");
  for (const a of plan.anyTime) out.push(`- [${a.done ? "x" : " "}] ${mdCell(a.process.title)}: ${mdCell(a.why)}`);
  out.push("", "## Events on record", "");
  if (events.length === 0) out.push("No events are saved.");
  for (const e of events) out.push(`- ${mdCell(redactContacts(e.title))}${e.date ? `, ${formatLongDate(e.date)}` : ", no date set"}`);
  out.push("", "## To pass on in person", "", "Society OS does not hold these. Hand them over directly and never write passwords in this document.", "");
  for (const step of handover?.steps ?? []) out.push(`- [ ] ${mdCell(step)}`);
  out.push("");
  return out.join("\n");
}
