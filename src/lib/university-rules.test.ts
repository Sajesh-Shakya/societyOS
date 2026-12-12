import { describe, expect, it } from "vitest";
import {
  evaluateUniversityRules,
  isWorkingDay,
  subtractWorkingDays,
  workingDaysBetween,
} from "./university-rules";
import type { ExtractedEventParams } from "./types";

const base: ExtractedEventParams = {
  university: "imperial",
  title: "t",
  summary: "s",
  eventDate: "2027-03-13",
  headcount: 15,
  estimatedSpendGbp: 0,
  sellsTicketsOrMerch: false,
  ticketPriceGbp: 0,
  isOffCampusTrip: false,
  isSportsCompetition: false,
  needsRoomBooking: false,
  involvesExternalCoach: false,
  isOvernightTrip: false,
  hasExternalSpeaker: false,
  isLargePerformance: false,
  isAdventureSport: false,
  hasSupplierInvoice: false,
  isOnlineVendor: false,
};
const ids = (p: Partial<ExtractedEventParams>) =>
  evaluateUniversityRules({ ...base, ...p }).flags.map((f) => f.id);

describe("working-day math", () => {
  it("skips weekends and bank holidays", () => {
    expect(isWorkingDay("2027-03-13")).toBe(false); // Saturday
    expect(isWorkingDay("2027-03-26")).toBe(false); // Good Friday
    // 5 working days before Mon 2027-03-08 -> Mon 2027-03-01
    expect(subtractWorkingDays("2027-03-08", 5)).toBe("2027-03-01");
    // Easter 2027 (Fri 26 + Mon 29 skipped): 1 wd before Tue 30 Mar -> Thu 25 Mar
    expect(subtractWorkingDays("2027-03-30", 1)).toBe("2027-03-25");
  });
  it("10 working days before Sat 2027-03-13 is Mon 2027-03-01", () => {
    expect(subtractWorkingDays("2027-03-13", 10)).toBe("2027-03-01");
  });
  it("workingDaysBetween is consistent with subtractWorkingDays", () => {
    const due = subtractWorkingDays("2027-03-13", 10);
    expect(workingDaysBetween(due, "2027-03-13")).toBe(10);
    expect(workingDaysBetween("2027-03-13", due)).toBe(-10);
  });
});

describe("Imperial rules", () => {
  it("budget blocker at exactly £500 (>=) but not £499", () => {
    expect(ids({ estimatedSpendGbp: 500 })).toContain("imperial-event-budget");
    expect(ids({ estimatedSpendGbp: 499 })).not.toContain("imperial-event-budget");
  });
  it("selling tickets/merch triggers budget regardless of spend", () => {
    expect(ids({ sellsTicketsOrMerch: true })).toContain("imperial-event-budget");
  });
  it("BUCS trip: budget BLOCKER + activity proposal + due dates", () => {
    const r = evaluateUniversityRules({
      ...base,
      estimatedSpendGbp: 800,
      isOffCampusTrip: true,
      isSportsCompetition: true,
      involvesExternalCoach: true,
    });
    expect(r.readinessStatus).toBe("ACTION_REQUIRED");
    const budget = r.flags.find((f) => f.id === "imperial-event-budget")!;
    expect(budget.severity).toBe("BLOCKER");
    expect(budget.dueDate).toBe("2027-03-01");
    expect(r.flags.map((f) => f.id)).toEqual(
      expect.arrayContaining(["imperial-activity-proposal", "imperial-coach"]),
    );
    expect(r.paymentRouting.route).toBe("Purchase Order");
  });
  it("room booking is 5 working days", () => {
    const f = evaluateUniversityRules({ ...base, needsRoomBooking: true }).flags.find(
      (x) => x.id === "imperial-room-booking",
    )!;
    expect(f.leadTimeWorkingDays).toBe(5);
  });
  it("payment routing: PO / card / expense, always warns on contracts", () => {
    expect(evaluateUniversityRules({ ...base, hasSupplierInvoice: true }).paymentRouting.route).toBe("Purchase Order");
    expect(evaluateUniversityRules({ ...base, estimatedSpendGbp: 100, isOnlineVendor: true }).paymentRouting.route).toBe("Union Credit Card");
    const small = evaluateUniversityRules({ ...base, estimatedSpendGbp: 40 }).paymentRouting;
    expect(small.route).toBe("Expense Claim");
    expect(small.warning).toMatch(/not authorised to sign supplier contracts/);
  });
  it("trivial event is READY", () => {
    expect(evaluateUniversityRules(base).readinessStatus).toBe("READY");
  });
  it("null event date -> no due dates, no crash", () => {
    const r = evaluateUniversityRules({ ...base, eventDate: null, estimatedSpendGbp: 900 });
    expect(r.flags.every((f) => f.dueDate === null)).toBe(true);
  });
});

describe("Exeter rules", () => {
  const ex = { ...base, university: "exeter" as const };
  const lead = (p: Partial<ExtractedEventParams>) =>
    evaluateUniversityRules({ ...ex, ...p }).flags.find((f) => f.id.startsWith("exeter-ira"))!;

  it("overnight = 20 wd, takes precedence over speaker", () => {
    expect(lead({ isOvernightTrip: true, hasExternalSpeaker: true }).leadTimeWorkingDays).toBe(20);
  });
  it("speaker / large performance = 15 wd", () => {
    expect(lead({ hasExternalSpeaker: true }).leadTimeWorkingDays).toBe(15);
    expect(lead({ isLargePerformance: true }).leadTimeWorkingDays).toBe(15);
  });
  it(">150 headcount (strict) or adventure = 10 wd", () => {
    expect(lead({ headcount: 151 }).leadTimeWorkingDays).toBe(10);
    expect(lead({ isAdventureSport: true }).leadTimeWorkingDays).toBe(10);
    expect(lead({ headcount: 150 }).id).toBe("exeter-ira-annual");
  });
  it("budget is strictly >£500", () => {
    expect(evaluateUniversityRules({ ...ex, estimatedSpendGbp: 500 }).flags.map((f) => f.id)).not.toContain("exeter-event-budget");
    expect(evaluateUniversityRules({ ...ex, estimatedSpendGbp: 501 }).flags.map((f) => f.id)).toContain("exeter-event-budget");
  });
  it("tickets route to FIXR with contract warning", () => {
    const r = evaluateUniversityRules({ ...ex, sellsTicketsOrMerch: true });
    expect(r.paymentRouting.route).toBe("FIXR Ticketing");
    expect(r.paymentRouting.warning).toMatch(/Guild review/);
  });
  it("Charity Ball preset: 15 wd IRA due date is computed from the event date", () => {
    const r = evaluateUniversityRules({
      ...ex, headcount: 180, hasExternalSpeaker: true, estimatedSpendGbp: 1400, sellsTicketsOrMerch: true,
    });
    const ira = r.flags.find((f) => f.id === "exeter-ira-speaker-performance")!;
    expect(ira.dueDate).toBe(subtractWorkingDays("2027-03-13", 15));
    expect(r.readinessStatus).toBe("ACTION_REQUIRED");
  });
});
