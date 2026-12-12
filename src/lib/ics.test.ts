import { describe, expect, it } from "vitest";
import { buildIcs, esc } from "./ics";
import type { EventPlan } from "./types";

const plan: EventPlan = {
  id: "11111111-1111-1111-1111-111111111111",
  university: "imperial",
  title: "BUCS, Nationals",
  summary: "Trip; with commas",
  event_date: "2027-03-13",
  headcount: 15,
  estimated_spend_gbp: 800,
  readiness_status: "ACTION_REQUIRED",
  whatsapp_announcement: "x",
  is_demo: true,
  compliance_flags: [
    { id: "a", title: "Event Budget", severity: "BLOCKER", leadTimeWorkingDays: 10, dueDate: "2027-03-01",
      actionRequired: "Do it", citationTitle: "c", citationUrl: "https://example.org" },
    { id: "b", title: "No date", severity: "INFO", leadTimeWorkingDays: null, dueDate: null,
      actionRequired: "n/a", citationTitle: "c", citationUrl: "https://example.org" },
  ],
};

describe("buildIcs", () => {
  const ics = buildIcs(plan, new Date("2026-12-12T10:00:00Z"));
  it("is a well-formed calendar with CRLF endings", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });
  it("emits one deadline (skips null dueDate) plus the event", () => {
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270301");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270313");
    expect(ics).toContain("DTSTAMP:20261212T100000Z");
  });
  it("escapes commas and semicolons", () => {
    expect(ics).toContain("EVENT: BUCS\\, Nationals");
  });
});

describe("esc", () => {
  it("escapes backslash, semicolon and comma", () => {
    expect(esc("a;b,c\\d")).toBe("a\\;b\\,c\\\\d");
  });
  it("neutralises every line-break variant so no property can be injected", () => {
    for (const nl of ["\n", "\r", "\r\n", "\u2028", "\u2029", "\u0085"]) {
      const out = esc(`x${nl}END:VEVENT${nl}BEGIN:VEVENT`);
      expect(out).toBe("x\\nEND:VEVENT\\nBEGIN:VEVENT");
      expect(/[\r\n\u2028\u2029\u0085]/.test(out)).toBe(false);
    }
  });
  it("strips other control characters", () => {
    expect(esc("a\u0000b\u001bc\u007fd")).toBe("abcd");
  });
  it("a hostile title cannot add lines to the calendar", () => {
    const evil = { ...plan, title: "x\r\nATTENDEE:mailto:evil@example.org" };
    const out = buildIcs(evil, new Date("2026-12-12T10:00:00Z"));
    expect(out).not.toMatch(/^ATTENDEE:/m);
  });
});
