import type { EventPlan } from "./types";

/** Escape text for an ICS property value. Untrusted (LLM-derived) text must never be able to start a new property line. */
export const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "") // control chars; line breaks are normalised below
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n|\u0085|\u2028|\u2029/g, "\\n");

/** RFC 5545 line folding at 75 octets (counted in characters; content is mostly ASCII). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  out.push(rest);
  return out.join("\r\n");
}

const compact = (iso: string) => iso.replace(/-/g, "");
function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function buildIcs(plan: EventPlan, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const org = plan.university === "imperial" ? "Imperial College Union" : "Exeter Students' Guild";
  const events: string[][] = [];

  for (const f of plan.compliance_flags) {
    if (!f.dueDate) continue;
    events.push([
      "BEGIN:VEVENT",
      `UID:${plan.id}-${f.id}@society-ops-autopilot`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(f.dueDate)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(f.dueDate))}`,
      `SUMMARY:${esc(`DEADLINE: ${f.title} (${plan.title})`)}`,
      `DESCRIPTION:${esc(`${org}. ${f.actionRequired} Source: ${f.citationUrl}`)}`,
      "BEGIN:VALARM",
      "TRIGGER:-P2D",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(`Due in 2 days: ${f.title}`)}`,
      "END:VALARM",
      "END:VEVENT",
    ]);
  }
  if (plan.event_date) {
    events.push([
      "BEGIN:VEVENT",
      `UID:${plan.id}-event@society-ops-autopilot`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(plan.event_date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(plan.event_date))}`,
      `SUMMARY:${esc(`EVENT: ${plan.title}`)}`,
      `DESCRIPTION:${esc(plan.summary)}`,
      "END:VEVENT",
    ]);
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Society Ops Autopilot//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...events.flat(),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
