import { describe, expect, it } from "vitest";
import { isIsoDate } from "../calendar/working-days";
import { getRulebook } from "../rules/registry";
import { getProcess, KEY_DATES, PROCESS_ID, PROCESSES, processesByArea, processesFor, upcomingKeyDates } from "./registry";
import { PROCESS_AREAS } from "./types";

const ALLOWED_HOSTS = new Set([
  "imperialcollegeunion.freshdesk.com",
  "eactivities.union.ic.ac.uk",
  "www.cognitoforms.com",
  "www.imperialcollegeunion.org",
]);

describe("process registry", () => {
  it("covers the 32 researched Imperial processes", () => {
    expect(processesFor("imperial")).toHaveLength(32);
    expect(processesFor("nowhere")).toEqual([]);
  });

  it("has unique, well-formed ids prefixed by a known university", () => {
    const ids = PROCESSES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROCESSES) {
      expect(p.id).toMatch(PROCESS_ID);
      expect(p.id.startsWith(`${p.universityId}.`)).toBe(true);
      expect(getRulebook(p.universityId)).toBeDefined();
      expect(getProcess(p.id)).toBe(p);
    }
    expect(getProcess("imperial.nope")).toBeUndefined();
  });

  it("gives every process steps, timing, a submitter and at least one source", () => {
    for (const p of PROCESSES) {
      expect(PROCESS_AREAS).toContain(p.area);
      expect(p.steps.length, p.id).toBeGreaterThanOrEqual(2);
      expect(p.sources.length, p.id).toBeGreaterThanOrEqual(1);
      for (const text of [p.title, p.summary, p.system, p.whoSubmits, p.timing]) expect(text.trim().length, p.id).toBeGreaterThan(3);
    }
  });

  it("only links to https pages on the union's own sites", () => {
    const urls = [...PROCESSES.flatMap((p) => [...p.sources.map((s) => s.url), ...(p.submitUrl ? [p.submitUrl] : [])]), ...KEY_DATES.map((k) => k.source.url)];
    for (const url of urls) {
      const u = new URL(url);
      expect(u.protocol).toBe("https:");
      expect(ALLOWED_HOSTS, url).toContain(u.hostname);
    }
  });

  it("never claims Society OS submits anything", () => {
    for (const p of PROCESSES) {
      const text = [p.summary, p.whoSubmits, ...p.steps].join(" ").toLowerCase();
      expect(text, p.id).not.toMatch(/society os (submits|sends|files)/);
      expect(text, p.id).not.toMatch(/we submit/);
    }
  });

  it("gives longer lead times only as named cases that really are longer", () => {
    const days = (lead: NonNullable<(typeof PROCESSES)[number]["lead"]>) =>
      "workingDays" in lead ? lead.workingDays * 1.4 : lead.calendar.count * (lead.calendar.unit === "months" ? 30 : lead.calendar.unit === "weeks" ? 7 : 1);
    for (const p of PROCESSES) {
      const ids = (p.leadVariants ?? []).map((v) => v.id);
      expect(new Set(ids).size, p.id).toBe(ids.length);
      for (const v of p.leadVariants ?? []) {
        expect(v.id, p.id).toMatch(/^[a-z0-9-]{1,40}$/);
        expect(p.lead, p.id).toBeDefined();
        expect(days(v.lead), `${p.id} ${v.id}`).toBeGreaterThan(days(p.lead!));
      }
    }
    expect(getProcess("imperial.activity-proposal")?.leadVariants?.map((v) => v.id)).toEqual(["external-speaker", "uk-trip", "union-venue", "large-or-international"]);
  });

  it("puts a response timer only on single-stage reviews", () => {
    for (const id of ["imperial.fundraising", "imperial.event-budget", "imperial.claim", "imperial.space-access"]) {
      expect(getProcess(id)?.responseWorkingDays, id).toBeUndefined();
    }
  });

  it("uses sane lead and response times", () => {
    for (const p of PROCESSES) {
      if (p.lead && "workingDays" in p.lead) expect(p.lead.workingDays).toBeGreaterThan(0);
      if (p.lead && "calendar" in p.lead) expect(p.lead.calendar.count).toBeGreaterThan(0);
      if (p.responseWorkingDays !== undefined) expect(p.responseWorkingDays).toBeGreaterThan(0);
    }
    expect(getProcess("imperial.room-booking")?.lead).toEqual({ workingDays: 5 });
    expect(getProcess("imperial.external-speaker")?.lead).toEqual({ calendar: { count: 6, unit: "weeks" } });
    expect(getProcess("imperial.sponsorship")?.responseWorkingDays).toBe(10);
  });

  it("marks dates the union has not published as needing a check", () => {
    expect(getProcess("imperial.annual-budget")?.confidence).toBe("policy-check");
  });

  it("groups by area in a fixed order with nothing lost", () => {
    const groups = processesByArea("imperial");
    expect(groups.map((g) => g.area)).toEqual(["events", "money", "committee"]);
    expect(groups.map((g) => g.processes.length)).toEqual([14, 8, 10]);
  });
});

describe("key dates", () => {
  it("are real dates with unique ids that point at real processes", () => {
    expect(new Set(KEY_DATES.map((k) => k.id)).size).toBe(KEY_DATES.length);
    for (const k of KEY_DATES) {
      expect(isIsoDate(k.date), k.id).toBe(true);
      if (k.endDate) {
        expect(isIsoDate(k.endDate), k.id).toBe(true);
        expect(k.endDate >= k.date, k.id).toBe(true);
      }
      if (k.processId) expect(getProcess(k.processId), k.id).toBeDefined();
    }
  });

  it("lists upcoming dates soonest first and includes today", () => {
    const upcoming = upcomingKeyDates("imperial", "2026-11-13");
    expect(upcoming[0]?.id).toBe("imperial.grants-round1-2026");
    expect(upcoming.map((k) => k.date)).toEqual([...upcoming.map((k) => k.date)].sort());
    expect(upcomingKeyDates("imperial", "2026-11-14")[0]?.id).toBe("imperial.coaches-term2-2027");
  });

  it("keeps a window until its last day", () => {
    expect(upcomingKeyDates("imperial", "2026-10-13").map((k) => k.id)).toContain("imperial.autumn-nominations-2026");
    expect(upcomingKeyDates("imperial", "2026-10-14").map((k) => k.id)).not.toContain("imperial.autumn-nominations-2026");
  });

  it("respects the limit and the university", () => {
    expect(upcomingKeyDates("imperial", "2026-08-01", 3)).toHaveLength(3);
    expect(upcomingKeyDates("exeter", "2026-08-01")).toEqual([]);
    expect(upcomingKeyDates("imperial", "2027-08-01")).toEqual([]);
  });
});
