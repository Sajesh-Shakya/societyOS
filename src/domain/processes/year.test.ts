import { IsoDateSchema } from "./request";
import { describe, expect, it } from "vitest";
import { academicYearOf } from "../academic-year";
import { handoverMarkdown } from "../exports/handover";
import { getProcess, KEY_DATES } from "./registry";
import { academicYear, trackingDate, yearAttention, trackedDay, yearPlan, type TrackedSummary } from "./year";

const state = (plan: ReturnType<typeof yearPlan>, id: string) => plan.items.find((i) => i.keyDate.id === id)?.state;

describe("academicYear", () => {
  it("starts on 1 August and ends on 31 July, on both sides", () => {
    expect(academicYear("2026-07-31")).toEqual({ label: "2025/26", start: "2025-08-01", end: "2026-07-31" });
    expect(academicYear("2026-08-01")).toEqual({ label: "2026/27", start: "2026-08-01", end: "2027-07-31" });
    expect(academicYear("2027-01-15").label).toBe("2026/27");
    expect(academicYear("2099-12-01").label).toBe("2099/00");
  });

  it("labels years the same way saved events do", () => {
    for (const day of ["2026-07-31", "2026-08-01", "2027-02-28", "2027-07-31"]) expect(academicYear(day).label).toBe(academicYearOf(day));
  });

  it("refuses a bad date", () => {
    expect(() => academicYear("soon")).toThrow(RangeError);
  });
});

describe("yearPlan", () => {
  it("lists only this committee year's dates, in order", () => {
    const plan = yearPlan("imperial", "2026-12-23");
    expect(plan.year.label).toBe("2026/27");
    expect(plan.datesMissing).toBe(false);
    expect(plan.items.length).toBe(KEY_DATES.filter((k) => k.date >= "2026-08-01" && k.date <= "2027-07-31").length);
    const dates = plan.items.map((i) => i.keyDate.date);
    expect(dates).toEqual([...dates].sort());
  });

  it("without a society, a past date is only passed, never missed", () => {
    const plan = yearPlan("imperial", "2026-12-26");
    expect(state(plan, "imperial.grants-round1-2026")).toBe("passed");
    expect(plan.items.some((i) => i.state === "missed")).toBe(false);
    expect(yearAttention(plan).map((i) => i.keyDate.id)).toEqual(["imperial.coaches-term2-2027"]);
  });

  it("marks a date due soon from 14 days before, and keeps a window open until its last day", () => {
    // Coach registration closes 2027-01-08.
    expect(state(yearPlan("imperial", "2026-12-24"), "imperial.coaches-term2-2027")).toBe("upcoming");
    expect(state(yearPlan("imperial", "2026-12-25"), "imperial.coaches-term2-2027")).toBe("due-soon");
    expect(state(yearPlan("imperial", "2027-01-08", []), "imperial.coaches-term2-2027")).toBe("due-soon");
    expect(state(yearPlan("imperial", "2027-01-09", []), "imperial.coaches-term2-2027")).toBe("missed");
    // Nominations run 5 to 13 October.
    expect(state(yearPlan("imperial", "2026-10-13", []), "imperial.autumn-nominations-2026")).toBe("due-soon");
    expect(state(yearPlan("imperial", "2026-10-14", []), "imperial.autumn-nominations-2026")).toBe("missed");
  });

  it("matches each request to one deadline, and a finished one wins", () => {
    const tracked: TrackedSummary[] = [
      { id: "r1", processId: "imperial.coaches", status: "submitted", on: "2026-12-01" },
      { id: "r2", processId: "imperial.coaches", status: "approved", on: "2026-12-10" },
      { id: "r3", processId: "imperial.sponsorship", status: "preparing", on: "2027-03-01" },
      { id: "r4", processId: "imperial.grants", status: "rejected", on: "2026-11-01" },
    ];
    const plan = yearPlan("imperial", "2027-01-20", tracked);
    expect(plan.items.find((i) => i.keyDate.id === "imperial.coaches-term2-2027")).toMatchObject({ state: "done", requestId: "r2" });
    // Term 1 registration closed before either request existed.
    expect(state(plan, "imperial.coaches-term1-2026")).toBe("missed");
    expect(plan.items.find((i) => i.keyDate.id === "imperial.sponsorship-end-2027")).toMatchObject({ state: "tracked", requestId: "r3" });
    // A rejected application does not cover the round.
    expect(state(plan, "imperial.grants-round1-2026")).toBe("missed");
    expect(yearAttention(plan).every((i) => i.requestId === null)).toBe(true);
  });

  it("an approved round-one grant leaves the later rounds open", () => {
    const plan = yearPlan("imperial", "2027-01-25", [{ id: "g1", processId: "imperial.grants", status: "approved", on: "2026-11-13" }]);
    expect(plan.items.find((i) => i.keyDate.id === "imperial.grants-round1-2026")).toMatchObject({ state: "done", requestId: "g1" });
    expect(plan.items.find((i) => i.keyDate.id === "imperial.grants-round2-2027")).toMatchObject({ state: "due-soon", requestId: null });
    expect(state(plan, "imperial.adf-round3-2027")).toBe("upcoming");
    expect(yearAttention(plan).map((i) => i.keyDate.id)).toContain("imperial.grants-round2-2027");
    // A request dated for round two belongs to round two, and not to the Harlington round a fortnight later.
    const next = yearPlan("imperial", "2027-01-25", [{ id: "g2", processId: "imperial.grants", status: "preparing", on: "2027-02-05" }]);
    expect(state(next, "imperial.grants-round1-2026")).toBe("missed");
    expect(next.items.find((i) => i.keyDate.id === "imperial.grants-round2-2027")).toMatchObject({ state: "tracked", requestId: "g2" });
    expect(next.items.find((i) => i.keyDate.id === "imperial.harlington-round2-2027")?.requestId).toBeNull();
  });

  it("credits no fund when a grant request is dated for none of several closing in the same round", () => {
    const plan = yearPlan("imperial", "2027-04-10", [{ id: "g", processId: "imperial.grants", status: "preparing", on: "2027-04-01" }]);
    for (const id of ["harlington-round3-2027", "trips-round3-2027", "adf-round3-2027"]) {
      expect(plan.items.find((i) => i.keyDate.id === `imperial.${id}`)).toMatchObject({ state: "upcoming", requestId: null });
    }
    const dated = yearPlan("imperial", "2027-04-10", [{ id: "g", processId: "imperial.grants", status: "preparing", on: "2027-05-14" }]);
    expect(dated.items.find((i) => i.keyDate.id === "imperial.adf-round3-2027")).toMatchObject({ state: "tracked", requestId: "g" });
    expect(dated.items.find((i) => i.keyDate.id === "imperial.harlington-round3-2027")?.requestId).toBeNull();
    expect(dated.needDeadline).toEqual([]);
  });

  it("does not credit a request made after a process's last deadline to that deadline", () => {
    const late = yearPlan("imperial", "2026-11-10", [{ id: "e", processId: "imperial.elections", status: "preparing", on: "2026-11-02" }]);
    expect(late.items.find((i) => i.keyDate.id === "imperial.autumn-voting-2026")).toMatchObject({ state: "missed", requestId: null });
    // The last day itself still counts.
    const onTheDay = yearPlan("imperial", "2026-11-10", [{ id: "e", processId: "imperial.elections", status: "preparing", on: "2026-10-22" }]);
    expect(onTheDay.items.find((i) => i.keyDate.id === "imperial.autumn-voting-2026")?.requestId).toBe("e");
  });

  it("dates a request with no needed-by date by when it was sent, else when it was made", () => {
    expect(trackedDay({ neededBy: "2027-05-14", submittedOn: "2027-04-01", createdOn: "2027-03-01" })).toEqual({ on: "2027-05-14" });
    expect(trackedDay({ submittedOn: "2026-10-20", createdOn: "2026-11-02" })).toEqual({ on: "2026-10-20", undated: true });
    expect(trackedDay({ neededBy: null, submittedOn: null, createdOn: "2026-10-01" })).toEqual({ on: "2026-10-01", undated: true });
  });

  it("matches an undated request only when its process has one deadline this year", () => {
    const undated = (processId: string, on: string, status: TrackedSummary["status"] = "submitted"): TrackedSummary => ({ id: "u", processId, status, on, undated: true });
    const covered = (plan: ReturnType<typeof yearPlan>) => plan.items.filter((i) => i.requestId === "u").map((i) => i.keyDate.id);
    // One round of elections (nominations and voting): matched, whether drafted early or logged after it was sent.
    const elections = yearPlan("imperial", "2026-11-10", [undated("imperial.elections", "2026-10-20")]);
    expect(covered(elections)).toEqual(["imperial.autumn-nominations-2026", "imperial.autumn-voting-2026"]);
    expect(elections.needDeadline).toEqual([]);
    // Sent after the only deadline closed: it is late, so the deadline stays missed and nothing is asked.
    const late = yearPlan("imperial", "2026-11-10", [undated("imperial.elections", "2026-11-02")]);
    expect(covered(late)).toEqual([]);
    expect(late.needDeadline).toEqual([]);
    // Drafted last July and sent this August: it belongs to this year by the day it was sent.
    expect(covered(yearPlan("imperial", "2026-08-20", [undated("imperial.elections", "2026-08-10")]))).toHaveLength(2);
    // Several grant rounds and funds: none is guessed, and the committee is asked which it is for.
    for (const on of ["2027-05-05", "2026-10-01", "2027-06-01"]) {
      const grants = yearPlan("imperial", "2027-05-20", [undated("imperial.grants", on)]);
      expect(covered(grants)).toEqual([]);
      expect(grants.needDeadline.map((n) => [n.requestId, n.process.id])).toEqual([["u", "imperial.grants"]]);
    }
    // Coaches have a deadline each term, so they are asked about too; a process with none is not.
    expect(yearPlan("imperial", "2026-10-01", [undated("imperial.coaches", "2026-09-01")]).needDeadline).toHaveLength(1);
    expect(yearPlan("imperial", "2026-10-01", [undated("imperial.training", "2026-09-01")]).needDeadline).toEqual([]);
    // A rejected request is not asked about.
    expect(yearPlan("imperial", "2027-05-20", [undated("imperial.grants", "2027-05-05", "rejected")]).needDeadline).toEqual([]);
  });

  it("covers an election's nominations and voting with one request", () => {
    const plan = yearPlan("imperial", "2026-10-20", [{ id: "e", processId: "imperial.elections", status: "submitted", on: "2026-10-01" }]);
    expect(plan.items.find((i) => i.keyDate.id === "imperial.autumn-nominations-2026")).toMatchObject({ state: "tracked", requestId: "e" });
    expect(plan.items.find((i) => i.keyDate.id === "imperial.autumn-voting-2026")).toMatchObject({ state: "tracked", requestId: "e" });
  });

  it("ignores a request from another committee year, on both sides of 1 August", () => {
    const at = (on: string) => state(yearPlan("imperial", "2027-01-20", [{ id: "old", processId: "imperial.sponsorship", status: "approved", on }]), "imperial.sponsorship-end-2027");
    expect(at("2026-07-31")).toBe("upcoming");
    expect(at("2026-08-01")).toBe("done");
    expect(at("2027-07-31")).toBe("done");
    expect(at("2027-08-01")).toBe("upcoming");
    expect(at("")).toBe("upcoming");
  });

  it("hands a confirmed deadline on to a new request, and an unconfirmed one not at all", () => {
    const key = (id: string) => KEY_DATES.find((k) => k.id === id)!;
    expect(trackingDate(key("imperial.coaches-term1-2026"))).toBe("2026-09-06");
    expect(trackingDate(key("imperial.autumn-nominations-2026"))).toBe("2026-10-13");
    const unconfirmed = KEY_DATES.filter((k) => k.confidence === "policy-check");
    expect(unconfirmed.length).toBeGreaterThan(0);
    for (const k of unconfirmed) expect(trackingDate(k)).toBeNull();
  });

  it("only accepts a real date as a preset deadline", () => {
    expect(IsoDateSchema.safeParse("2026-09-06").data).toBe("2026-09-06");
    for (const bad of ["2026-02-30", "06/09/2026", "", "1999-01-01", ["2026-09-06"], undefined, "2026-09-06&x=1"]) {
      expect(IsoDateSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("keeps a minibus approval for three years, and training for one", () => {
    const done = (processId: string, on: string) =>
      yearPlan("imperial", "2026-12-23", [{ id: "x", processId, status: "approved", on }]).anyTime.find((a) => a.process.id === processId)?.done;
    expect(done("imperial.minibus-driver", "2024-08-01")).toBe(true);
    expect(done("imperial.minibus-driver", "2024-07-31")).toBe(false);
    expect(done("imperial.minibus-driver", "2025-11-02")).toBe(true);
    expect(done("imperial.training", "2026-07-31")).toBe(false);
    expect(done("imperial.training", "2026-08-01")).toBe(true);
  });

  it("lists the yearly jobs with no fixed date, each a real process", () => {
    const plan = yearPlan("imperial", "2026-12-23", [{ id: "t", processId: "imperial.training", status: "closed", on: "2026-09-10" }]);
    expect(plan.anyTime.length).toBeGreaterThanOrEqual(3);
    for (const a of plan.anyTime) expect(getProcess(a.process.id)).toBeDefined();
    expect(plan.anyTime.find((a) => a.process.id === "imperial.training")).toMatchObject({ done: true, requestId: "t" });
    expect(plan.anyTime.find((a) => a.process.id === "imperial.minibus-driver")).toMatchObject({ done: false, requestId: null });
  });

  it("says so when the Union's dates for a year are not loaded, and has nothing for another union", () => {
    const later = yearPlan("imperial", "2031-01-01", []);
    expect(later.datesMissing).toBe(true);
    expect(later.items).toEqual([]);
    const exeter = yearPlan("exeter", "2026-12-23");
    expect(exeter.items).toEqual([]);
    expect(exeter.anyTime).toEqual([]);
  });
});

describe("handoverMarkdown", () => {
  const plan = yearPlan("imperial", "2027-06-01", [{ id: "r", processId: "imperial.sponsorship", status: "submitted", on: "2027-05-01" }]);
  const doc = handoverMarkdown({
    societyName: "Judo | <b>Club</b>",
    todayIso: "2027-06-01",
    plan,
    openRequests: [{ title: "Kit sponsor [draft](http://x)", processTitle: "Sponsorship", reference: "REF-9", tracking: { next: "Chase the Union." } }],
    events: [{ title: "Grading", date: "2027-06-12" }, { title: "Social", date: null }],
  });

  it("covers open requests, the year's dates, events and what to pass on in person", () => {
    expect(doc).toContain("committee year 2026/27");
    expect(doc).toContain("reference REF-9");
    expect(doc).toContain("Chase the Union.");
    expect(doc).toContain("Sponsorship agreements end. In progress.");
    expect(doc).toContain("Grading, Saturday, 12 June 2027");
    expect(doc).toContain("Social, no date set");
    expect(doc).toContain("- [ ] Pass on logins for the group email and social accounts.");
    expect(doc).toContain("never write passwords");
  });

  it("takes contact details out of titles a committee member typed", () => {
    const typed = handoverMarkdown({
      societyName: "Judo",
      todayIso: "2027-06-01",
      plan,
      openRequests: [{ title: "Committee vacancy: fixture-officer@example.test, 07700 900123", processTitle: "Co-opting", reference: "88213123", tracking: { next: "Submit." } }],
      events: [{ title: "Social, ask @sam.lee", date: null }],
    });
    expect(typed).not.toContain("example.test");
    expect(typed).not.toContain("900123");
    expect(typed).not.toContain("@sam.lee");
    expect(typed).toContain("Committee vacancy: \\[removed\\]");
    // A reference number is the Union's, and is kept whole.
    expect(typed).toContain("reference 88213123");
  });

  it("keeps the warning on a date the Union has not pinned down", () => {
    expect(doc).toMatch(/Incubator report due\. [^\n]*confirm it with the Union\./);
    expect(doc).not.toMatch(/Handover complete\. [^\n]*confirm it with the Union/);
  });

  it("escapes names and titles so they cannot become markup or links", () => {
    expect(doc).toContain("Judo \\| &lt;b&gt;Club&lt;/b&gt;");
    expect(doc).not.toContain("[draft](http://x)");
    expect(doc).not.toContain("<b>");
  });

  it("says so when there is nothing open and nothing saved", () => {
    const empty = handoverMarkdown({ societyName: "Chess", todayIso: "2031-01-01", plan: yearPlan("imperial", "2031-01-01", []), openRequests: [], events: [] });
    expect(empty).toContain("Nothing is open.");
    // Another university gets no Imperial steps or dates.
    const other = handoverMarkdown({ societyName: "Chess", todayIso: "2027-06-01", plan: yearPlan("exeter", "2027-06-01", []), openRequests: [], events: [] });
    expect(doc).toContain("The new committee takes office on 1 August.");
    expect(other).not.toContain("1 August");
    expect(other).not.toContain("eActivities");
    expect(empty).toContain("No events are saved.");
    expect(empty).toContain("not in Society OS yet");
  });
});
