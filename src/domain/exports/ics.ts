import { addDays } from "../calendar/working-days";
import type { PlanContent } from "../event";
import type { Evaluation } from "../rules/types";

/** Escapes text for an ICS property value so untrusted text can never start a new property line. */
export const icsEscape = (s: string): string =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n|\u0085|\u2028|\u2029/g, "\\n");

/** RFC 5545 folding: lines of at most 75 octets, continuation lines start with a space. */
export function icsFold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out.push(current);
      current = " ";
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n");
}

const compact = (iso: string) => iso.replace(/-/g, "");

/** All-day entries for each submission deadline (with a 2-day alarm) plus the event itself. */
export function buildIcs(planId: string, content: PlanContent, evaluation: Evaluation, now: Date): string {
  const { facts } = content;
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Society OS//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];

  for (const r of evaluation.requirements) {
    if (!r.dueDate) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${planId}-${r.id}@societyos`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(r.dueDate)}`,
      `DTEND;VALUE=DATE:${compact(addDays(r.dueDate, 1))}`,
      `SUMMARY:${icsEscape(`Deadline: ${r.title} (${facts.title})`)}`,
      `DESCRIPTION:${icsEscape(`${r.action} File in: ${r.system}.${r.source ? ` Source: ${r.source.url}` : ""}`)}`,
      "BEGIN:VALARM",
      "TRIGGER:-P2D",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(`Due in 2 days: ${r.title}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  if (facts.eventDate) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${planId}-event@societyos`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(facts.eventDate)}`,
      `DTEND;VALUE=DATE:${compact(addDays(facts.eventDate, 1))}`,
      `SUMMARY:${icsEscape(facts.title)}`,
      `DESCRIPTION:${icsEscape(facts.summary)}`,
      ...(facts.location ? [`LOCATION:${icsEscape(facts.location)}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join("\r\n") + "\r\n";
}
