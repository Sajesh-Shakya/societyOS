import { describe, expect, it } from "vitest";
import { addWorkingDays, type WorkingCalendar } from "../calendar/working-days";
import { getProcess } from "./registry";
import { attentionDate, compareTracking, RequestInputSchema, leadFor, requestReminder, submitByDate, trackRequest } from "./request";

const room = getProcess("imperial.room-booking")!;
const speaker = getProcess("imperial.external-speaker")!;
const handover = getProcess("imperial.handover")!;
const WINTER: WorkingCalendar = { closures: [{ from: "2026-12-24", to: "2027-01-01", label: "Closure" }] };

const base = { processId: "imperial.room-booking", title: "Dojo for grading", neededBy: "2027-03-15", status: "preparing", submittedOn: null };

describe("addWorkingDays", () => {
  it("does not count the start day", () => {
    expect(addWorkingDays("2027-03-01", 0)).toBe("2027-03-01");
    expect(addWorkingDays("2027-03-01", 1)).toBe("2027-03-02");
    expect(addWorkingDays("2027-03-01", 5)).toBe("2027-03-08");
  });
  it("skips weekends, bank holidays and closures", () => {
    expect(addWorkingDays("2027-03-05", 1)).toBe("2027-03-08");
    // Good Friday 26 March and Easter Monday 29 March 2027.
    expect(addWorkingDays("2027-03-25", 1)).toBe("2027-03-30");
    expect(addWorkingDays("2026-12-23", 1, WINTER)).toBe("2027-01-04");
  });
  it("rejects bad input", () => {
    expect(() => addWorkingDays("2027-02-30", 1)).toThrow(RangeError);
    expect(() => addWorkingDays("2027-03-01", -1)).toThrow(RangeError);
    expect(() => addWorkingDays("2027-03-01", 1.5)).toThrow(RangeError);
  });
});

describe("RequestInputSchema", () => {
  it("accepts a request being prepared and fills defaults", () => {
    const r = RequestInputSchema.parse(base);
    expect(r.reference).toBe("");
    expect(r.notes).toBe("");
    expect(r.submittedOn).toBeNull();
  });
  it("turns empty dates into null", () => {
    expect(RequestInputSchema.parse({ ...base, neededBy: "", submittedOn: "" }).neededBy).toBeNull();
  });
  it("rejects unknown processes, impossible dates and long text", () => {
    expect(RequestInputSchema.safeParse({ ...base, processId: "imperial.made-up" }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, processId: "../etc" }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, neededBy: "2027-02-30" }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, title: "" }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, title: "x".repeat(121) }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, title: "x".repeat(120) }).success).toBe(true);
    expect(RequestInputSchema.safeParse({ ...base, notes: "x".repeat(2001) }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, status: "sent" }).success).toBe(false);
  });
  it("needs a submitted date once the status moves past preparing, and none before", () => {
    expect(RequestInputSchema.safeParse({ ...base, status: "submitted" }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, status: "submitted", submittedOn: "2027-03-01" }).success).toBe(true);
    expect(RequestInputSchema.safeParse({ ...base, status: "preparing", submittedOn: "2027-03-01" }).success).toBe(false);
  });
});

describe("submitByDate", () => {
  it("counts working days back for a room booking", () => {
    expect(submitByDate(room.lead!, "2027-03-15")).toBe("2027-03-08");
  });
  it("counts calendar weeks back for a speaker and lands on a working day", () => {
    expect(submitByDate(speaker.lead!, "2027-03-15")).toBe("2027-02-01");
    // 6 weeks before Sunday 14 March is Sunday 31 January: roll back to Friday.
    expect(submitByDate(speaker.lead!, "2027-03-14")).toBe("2027-01-29");
  });
  it("honours closures", () => {
    expect(submitByDate(room.lead!, "2027-01-06", WINTER)).toBe("2026-12-21");
  });
});

describe("trackRequest while preparing", () => {
  const at = (today: string) => trackRequest(room, { status: "preparing", neededBy: "2027-03-15", submittedOn: null }, today);

  it("is on track with more than 5 working days to the submit-by date", () => {
    const t = at("2027-02-26");
    expect(t).toMatchObject({ state: "on-track", submitBy: "2027-03-08", workingDaysLeft: 6 });
  });
  it("is due soon at exactly 5 working days", () => {
    expect(at("2027-03-01")).toMatchObject({ state: "due-soon", workingDaysLeft: 5 });
  });
  it("says submit today on the submit-by date", () => {
    const t = at("2027-03-08");
    expect(t).toMatchObject({ state: "due-soon", workingDaysLeft: 0 });
    expect(t.next).toBe("Submit today.");
  });
  it("is late the working day after", () => {
    expect(at("2027-03-09")).toMatchObject({ state: "late", workingDaysLeft: -1 });
  });
  it("uses the singular for one day", () => {
    expect(at("2027-03-05").next).toContain("1 working day,");
  });
  it("has no countdown without a needed-by date", () => {
    expect(trackRequest(room, { status: "preparing", neededBy: null, submittedOn: null }, "2027-03-01")).toMatchObject({ state: "no-date", submitBy: null });
  });

  it("treats the needed-by date as the deadline when the process has no lead or response time", () => {
    const grants = getProcess("imperial.grants")!;
    expect(grants.lead).toBeUndefined();
    const t = trackRequest(grants, { status: "preparing", neededBy: "2027-02-05", submittedOn: null }, "2027-02-03");
    expect(t).toMatchObject({ state: "due-soon", submitBy: "2027-02-05" });
    expect(requestReminder(t, "2027-02-03")).toEqual({ stage: "3d", dueDate: "2027-02-05" });
    // A weekend deadline moves back to the Friday.
    expect(trackRequest(handover, { status: "preparing", neededBy: "2027-07-31", submittedOn: null }, "2027-03-01").submitBy).toBe("2027-07-30");
  });

  it("leaves the full lead time before a weekend date", () => {
    // Saturday 13 March 2027: five working days must fit before it, so Friday 5 March, not Monday 8.
    expect(submitByDate({ workingDays: 5 }, "2027-03-13")).toBe("2027-03-05");
    expect(submitByDate({ workingDays: 5 }, "2027-03-14")).toBe("2027-03-05");
    expect(submitByDate({ workingDays: 5 }, "2027-03-12")).toBe("2027-03-05");
    expect(submitByDate({ workingDays: 5 }, "2027-03-15")).toBe("2027-03-08");
    for (const needed of ["2027-03-13", "2027-03-14", "2027-03-15", "2027-03-29", "2027-05-03"]) {
      const by = submitByDate({ workingDays: 5 }, needed);
      expect(addWorkingDays(by, 5) <= needed, needed).toBe(true);
      expect(addWorkingDays(addWorkingDays(by, 1), 5) <= needed, needed).toBe(false);
    }
  });

  it("does not turn a response time into a lead time", () => {
    const po = getProcess("imperial.purchase-order")!;
    expect(po.lead).toBeUndefined();
    expect(po.responseWorkingDays).toBe(10);
    expect(leadFor(po)).toEqual({ workingDays: 0 });
    expect(trackRequest(po, { status: "preparing", neededBy: "2027-03-15", submittedOn: null }, "2027-02-01").submitBy).toBe("2027-03-15");
  });

  it("uses the longer lead time of a chosen case, and the usual one otherwise", () => {
    const proposal = getProcess("imperial.activity-proposal")!;
    const at = (variant?: string) => trackRequest(proposal, { status: "preparing", neededBy: "2027-06-15", submittedOn: null, variant }, "2027-01-04").submitBy;
    expect(at()).toBe("2027-05-25");
    expect(at("")).toBe("2027-05-25");
    expect(at("external-speaker")).toBe("2027-05-04");
    expect(at("uk-trip")).toBe("2027-05-14");
    expect(at("large-or-international")).toBe("2027-04-15");
    expect(at("not-a-case")).toBe("2027-05-25");
  });

  it("does not say submit today on the weekend before a Monday deadline", () => {
    const at = (today: string) => trackRequest(room, { status: "preparing", neededBy: "2027-03-15", submittedOn: null }, today);
    expect(at("2027-03-06")).toMatchObject({ state: "due-soon", workingDaysLeft: 0, next: "Submit on 2027-03-08, the next working day." });
    expect(at("2027-03-07").next).toBe("Submit on 2027-03-08, the next working day.");
    expect(at("2027-03-08").next).toBe("Submit today.");
    expect(at("2027-03-05").next).toBe("Submit within 1 working day, by 2027-03-08.");
  });
});

describe("trackRequest once submitted", () => {
  const at = (today: string) => trackRequest(room, { status: "submitted", neededBy: "2027-03-15", submittedOn: "2027-03-01" }, today);

  it("waits until the response time runs out", () => {
    expect(at("2027-03-02")).toMatchObject({ state: "waiting", respondBy: "2027-03-08", workingDaysLeft: 4 });
    expect(at("2027-03-08")).toMatchObject({ state: "waiting", workingDaysLeft: 0 });
  });
  it("says chase the working day after", () => {
    const t = at("2027-03-09");
    expect(t).toMatchObject({ state: "chase", workingDaysLeft: -1 });
    expect(t.next).toContain("1 working day after");
  });
  it("does not count a weekend as overdue", () => {
    const friday = trackRequest(room, { status: "submitted", neededBy: null, submittedOn: "2027-03-05" }, "2027-03-13");
    expect(friday).toMatchObject({ state: "waiting", respondBy: "2027-03-12", workingDaysLeft: 0 });
    expect(trackRequest(room, { status: "submitted", neededBy: null, submittedOn: "2027-03-05" }, "2027-03-15")).toMatchObject({ state: "chase", workingDaysLeft: -1 });
    expect(trackRequest(room, { status: "submitted", neededBy: null, submittedOn: "2027-03-05" }, "2027-03-16")).toMatchObject({ state: "chase", workingDaysLeft: -2 });
  });
  it("waits without a date when the union publishes no response time", () => {
    expect(trackRequest(speaker, { status: "submitted", neededBy: null, submittedOn: "2027-03-01" }, "2027-06-01")).toMatchObject({ state: "waiting", respondBy: null, workingDaysLeft: null });
  });
  it("asks for action on changes and stops on a final status", () => {
    expect(trackRequest(room, { status: "changes_requested", neededBy: null, submittedOn: "2027-03-01" }, "2027-03-20").state).toBe("act");
    for (const status of ["approved", "rejected", "closed"] as const) {
      expect(trackRequest(room, { status, neededBy: null, submittedOn: "2027-03-01" }, "2027-03-20").state).toBe("done");
    }
  });
});

describe("ordering", () => {
  const t = (status: "preparing" | "submitted" | "approved", neededBy: string | null, submittedOn: string | null) =>
    trackRequest(room, { status, neededBy, submittedOn }, "2027-03-09");

  it("puts late and unanswered requests first and finished ones last", () => {
    const late = t("preparing", "2027-03-15", null);
    const chase = t("submitted", null, "2027-03-01");
    const soon = t("preparing", "2027-03-22", null);
    const later = t("preparing", "2027-06-01", null);
    const done = t("approved", null, "2027-03-01");
    const sorted = [done, later, soon, chase, late].sort(compareTracking);
    expect(sorted.map((x) => x.state)).toEqual(["late", "chase", "due-soon", "on-track", "done"]);
  });
  it("orders by date within a state", () => {
    const a = t("preparing", "2027-06-01", null);
    const b = t("preparing", "2027-05-01", null);
    expect([a, b].sort(compareTracking)[0]).toBe(b);
  });
  it("picks the date that matters now", () => {
    expect(attentionDate(t("preparing", "2027-06-01", null))).toBe("2027-05-24");
    expect(attentionDate(t("submitted", "2027-06-01", "2027-03-01"))).toBe("2027-03-08");
    expect(attentionDate(t("approved", "2027-06-01", "2027-03-01"))).toBeNull();
  });
});

describe("requestReminder", () => {
  const preparing = (today: string) => {
    const t = trackRequest(room, { status: "preparing", neededBy: "2027-03-15", submittedOn: null }, today);
    return requestReminder(t, today);
  };

  it("stays quiet more than 7 days before the submit-by date", () => {
    expect(preparing("2027-02-28")).toBeNull();
  });
  it("steps through 7d, 3d, 1d and overdue at their boundaries", () => {
    expect(preparing("2027-03-01")).toEqual({ stage: "7d", dueDate: "2027-03-08" });
    expect(preparing("2027-03-04")).toEqual({ stage: "7d", dueDate: "2027-03-08" });
    expect(preparing("2027-03-05")).toEqual({ stage: "3d", dueDate: "2027-03-08" });
    expect(preparing("2027-03-06")).toEqual({ stage: "3d", dueDate: "2027-03-08" });
    expect(preparing("2027-03-07")).toEqual({ stage: "1d", dueDate: "2027-03-08" });
    expect(preparing("2027-03-08")).toEqual({ stage: "1d", dueDate: "2027-03-08" });
    expect(preparing("2027-03-09")).toEqual({ stage: "overdue", dueDate: "2027-03-08" });
  });
  it("nudges to chase only once the response time has passed", () => {
    const at = (today: string) =>
      requestReminder(trackRequest(room, { status: "submitted", neededBy: "2027-03-15", submittedOn: "2027-03-01" }, today), today);
    expect(at("2027-03-08")).toBeNull();
    expect(at("2027-03-09")).toEqual({ stage: "chase", dueDate: "2027-03-08" });
  });
  it("sends nothing without a date, after changes are requested or once finished", () => {
    const quiet = (status: "preparing" | "changes_requested" | "approved", neededBy: string | null, submittedOn: string | null) =>
      requestReminder(trackRequest(room, { status, neededBy, submittedOn }, "2027-03-09"), "2027-03-09");
    expect(quiet("preparing", null, null)).toBeNull();
    expect(quiet("changes_requested", "2027-03-15", "2027-03-01")).toBeNull();
    expect(quiet("approved", "2027-03-15", "2027-03-01")).toBeNull();
  });
});

describe("request input limits", () => {
  const base = { processId: "imperial.activity-proposal", title: "Trip", status: "preparing" as const, neededBy: "", submittedOn: "" };

  it("accepts only the cases the chosen process has", () => {
    expect(RequestInputSchema.parse(base).variant).toBe("");
    expect(RequestInputSchema.safeParse({ ...base, variant: "uk-trip" }).success).toBe(true);
    expect(RequestInputSchema.safeParse({ ...base, variant: "concert-hall-production" }).success).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, processId: "imperial.room-booking", variant: "uk-trip" }).success).toBe(false);
  });

  it("rejects dates the calendar cannot work with, on both sides of each limit", () => {
    const ok = (neededBy: string) => RequestInputSchema.safeParse({ ...base, neededBy }).success;
    expect(ok("2019-12-31")).toBe(false);
    expect(ok("2020-01-01")).toBe(true);
    expect(ok("2100-12-31")).toBe(true);
    expect(ok("2101-01-01")).toBe(false);
    expect(RequestInputSchema.safeParse({ ...base, status: "submitted", submittedOn: "9999-12-31" }).success).toBe(false);
  });

  it("tracks any accepted date without throwing", () => {
    for (const p of [room, speaker, handover]) {
      for (const d of ["2020-01-01", "2100-12-31"]) {
        expect(() => trackRequest(p, { status: "preparing", neededBy: d, submittedOn: null }, "2027-01-01")).not.toThrow();
        expect(() => trackRequest(p, { status: "submitted", neededBy: d, submittedOn: d }, "2027-01-01")).not.toThrow();
      }
    }
  });
});
