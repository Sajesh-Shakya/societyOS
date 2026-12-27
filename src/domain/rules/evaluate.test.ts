import { describe, expect, it } from "vitest";
import { addDays, addWorkingDays, subtractWorkingDays, workingDayDeadline } from "../calendar/working-days";
import { getProcess } from "../processes/registry";
import { trackRequest } from "../processes/request";
import { emptyFacts, FACT_FLAGS, type EventFacts, type FactFlag } from "../event";
import { evaluate, UnknownRulebookError } from "./evaluate";
import { presetDate, renderPreset } from "./presets";
import { getRulebook, RULEBOOKS } from "./registry";
import { EXETER, individualRaTier } from "./rulebooks/exeter";
import { IMPERIAL } from "./rulebooks/imperial";

const TODAY = "2027-02-01";
const EVENT = "2027-03-12"; // a Friday, no bank holidays in the preceding four weeks

const imperial = (over: Partial<EventFacts> = {}): EventFacts => ({ ...emptyFacts("imperial", "icu"), eventDate: EVENT, ...over });
const exeter = (over: Partial<EventFacts> = {}, body = "guild"): EventFacts => ({
  ...emptyFacts("exeter", body),
  eventDate: EVENT,
  ...over,
});
const ids = (facts: EventFacts, spendGbp?: number) =>
  evaluate(facts, { today: TODAY, spendGbp }).requirements.map((r) => r.id);
const req = (facts: EventFacts, id: string, spendGbp?: number) =>
  evaluate(facts, { today: TODAY, spendGbp }).requirements.find((r) => r.id === id);
const noticeIds = (facts: EventFacts) => evaluate(facts, { today: TODAY }).notices.map((n) => n.id);

describe("registry", () => {
  it("has unique rulebook, body and preset ids", () => {
    expect(new Set(RULEBOOKS.map((r) => r.id)).size).toBe(RULEBOOKS.length);
    const presets = RULEBOOKS.flatMap((r) => r.presets.map((p) => p.id));
    expect(new Set(presets).size).toBe(presets.length);
  });

  it("gives every university a high-trigger and a low-trigger preset on a valid body", () => {
    for (const book of RULEBOOKS) {
      expect(book.presets.some((p) => p.trigger === "high")).toBe(true);
      expect(book.presets.some((p) => p.trigger === "low")).toBe(true);
      for (const p of book.presets) expect(book.bodies.map((b) => b.id)).toContain(p.bodyId);
    }
  });

  it("renders preset dates on a future Saturday", () => {
    const preset = getRulebook("imperial")!.presets[0];
    const date = presetDate(preset, TODAY);
    expect(new Date(`${date}T00:00:00Z`).getUTCDay()).toBe(6);
    expect(date >= addDays(TODAY, preset.daysAhead)).toBe(true);
    expect(renderPreset(preset, TODAY)).not.toContain("{date}");
  });

  it("rejects unknown universities and bodies", () => {
    expect(() => evaluate(emptyFacts("oxford", "x"), { today: TODAY })).toThrow(UnknownRulebookError);
    expect(() => evaluate(emptyFacts("imperial", "guild"), { today: TODAY })).toThrow(UnknownRulebookError);
  });

  it("gives every requirement and notice a unique id, for every single flag", () => {
    for (const book of RULEBOOKS) {
      for (const body of book.bodies) {
        const all = Object.fromEntries(FACT_FLAGS.map((f) => [f, true]));
        const result = evaluate(
          { ...emptyFacts(book.id, body.id), ...all, eventDate: EVENT, headcount: 500, estimatedSpendGbp: 5000 },
          { today: TODAY },
        );
        const reqIds = result.requirements.map((r) => r.id);
        expect(new Set(reqIds).size).toBe(reqIds.length);
        const nIds = result.notices.map((n) => n.id);
        expect(new Set(nIds).size).toBe(nIds.length);
        for (const r of result.requirements) {
          expect(r.id.startsWith(`${book.id}.`)).toBe(true);
          if (r.confidence === "verified") expect(r.source ?? r.system).toBeTruthy();
        }
      }
    }
  });
});

describe("Imperial College Union", () => {
  it("needs nothing for a small free campus social", () => {
    const result = evaluate(imperial({ estimatedSpendGbp: 60 }), { today: TODAY });
    expect(result.requirements).toEqual([]);
    expect(result.status).toBe("ready");
    expect(result.payment.id).toBe("imperial.expense-claim");
  });

  describe("Event Budget threshold (>= £500, inclusive)", () => {
    it.each([
      [499.99, false],
      [500, true],
      [500.01, true],
    ])("£%s -> required: %s", (spend, required) => {
      expect(ids(imperial(), spend).includes("imperial.event-budget")).toBe(required);
    });

    it("is required for any ticketed or merch event regardless of spend", () => {
      expect(ids(imperial({ isTicketed: true }), 0)).toContain("imperial.event-budget");
      expect(ids(imperial({ sellsMerch: true }), 0)).toContain("imperial.event-budget");
    });

    it("allows 10 working days per approver after the group's own sign-off, as a policy check", () => {
      const budget = req(imperial(), "imperial.event-budget", 500)!;
      expect(budget.leadWorkingDays).toBe(10);
      expect(budget.leadConfidence).toBe("policy-check");
      expect(budget.dueDate).toBe("2027-02-26");
      expect(req(imperial(), "imperial.event-budget", 1000)!.leadWorkingDays).toBe(10);
      // Over £1,000 the Activities Team also approves.
      expect(req(imperial(), "imperial.event-budget", 1000.01)).toMatchObject({ leadWorkingDays: 20, dueDate: "2027-02-12" });
    });
  });

  describe("payment route threshold (>= £200, inclusive)", () => {
    it.each([
      [199.99, "imperial.expense-claim"],
      [200, "imperial.purchase-order"],
      [200.01, "imperial.purchase-order"],
    ])("£%s -> %s", (spend, route) => {
      expect(evaluate(imperial(), { today: TODAY, spendGbp: spend }).payment.id).toBe(route);
    });

    it("routes any supplier invoice to a purchase order", () => {
      const result = evaluate(imperial({ hasSupplierInvoice: true }), { today: TODAY, spendGbp: 50 });
      expect(result.payment.id).toBe("imperial.purchase-order");
    });

    it("tells expense claimants about proof of purchase and the banking screenshot", () => {
      const { payment } = evaluate(imperial(), { today: TODAY, spendGbp: 50 });
      expect(payment.warnings.join(" ")).toMatch(/proof of purchase.*screenshot/);
    });

    it("uses the live budget total over the estimate", () => {
      const facts = imperial({ estimatedSpendGbp: 50 });
      expect(evaluate(facts, { today: TODAY }).payment.id).toBe("imperial.expense-claim");
      expect(evaluate(facts, { today: TODAY, spendGbp: 200 }).payment.id).toBe("imperial.purchase-order");
      expect(evaluate(facts, { today: TODAY, spendGbp: 500 }).requirements).toHaveLength(1);
    });
  });

  describe("Activity Proposal", () => {
    const triggers: FactFlag[] = [
      "isOffCampus",
      "isCompetition",
      "isOvernight",
      "isInternational",
      "hasExternalSpeaker",
      "isLargePerformance",
      "isAdventureActivity",
      "hasContractOrSponsorship",
    ];
    it.each(triggers)("is triggered by %s alone", (flag) => {
      const proposal = req(imperial({ [flag]: true }), "imperial.activity-proposal")!;
      expect(proposal.confidence).toBe("verified");
      expect(proposal.source?.url).toMatch(/^https:\/\/(www\.imperialcollegeunion\.org|imperialcollegeunion\.freshdesk\.com)\//);
    });

    it.each(FACT_FLAGS.filter((f) => !triggers.includes(f)))("is not triggered by %s alone", (flag) => {
      expect(ids(imperial({ [flag]: true }))).not.toContain("imperial.activity-proposal");
    });

    // Event Fri 12 March 2027. Timeframes are the Union's published ones, in calendar weeks and months.
    it.each<[string, Partial<EventFacts>, { count: number; unit: string }, string]>([
      ["other activity: 3 weeks", { isOffCampus: true }, { count: 3, unit: "weeks" }, "2027-02-19"],
      ["external speaker: 6 weeks", { hasExternalSpeaker: true }, { count: 6, unit: "weeks" }, "2027-01-29"],
      ["UK trip: 1 month", { isOvernight: true }, { count: 1, unit: "months" }, "2027-02-12"],
      ["international trip: 2 months", { isInternational: true }, { count: 2, unit: "months" }, "2027-01-12"],
      ["large event: 2 months", { headcount: 100 }, { count: 2, unit: "months" }, "2027-01-12"],
      ["speaker on a UK trip: the longer 6 weeks", { hasExternalSpeaker: true, isOvernight: true }, { count: 6, unit: "weeks" }, "2027-01-29"],
      ["speaker to 100 people: the longer 2 months", { hasExternalSpeaker: true, headcount: 100 }, { count: 2, unit: "months" }, "2027-01-12"],
    ])("%s", (_name, over, lead, due) => {
      const proposal = req(imperial(over), "imperial.activity-proposal")!;
      expect(proposal.leadCalendar).toEqual(lead);
      expect(proposal.leadWorkingDays).toBeNull();
      expect(proposal.dueDate).toBe(due);
    });

    it("treats 100 attendees as a large event and 99 as not", () => {
      expect(ids(imperial({ headcount: 99 }))).not.toContain("imperial.activity-proposal");
      expect(ids(imperial({ headcount: 100 }))).toContain("imperial.activity-proposal");
    });

    it("moves a due date that lands on a weekend back to the Friday", () => {
      // Sat 13 March less 3 weeks is Sat 20 February.
      expect(req(imperial({ isOffCampus: true, eventDate: "2027-03-13" }), "imperial.activity-proposal")!.dueDate).toBe("2027-02-19");
    });

    it("clamps a month lead to the end of a shorter month", () => {
      expect(req(imperial({ isOvernight: true, eventDate: "2027-03-31" }), "imperial.activity-proposal")!.dueDate).toBe("2027-02-26");
    });

    it("uses the published 13 November cut-off for winter break and January activities", () => {
      for (const eventDate of ["2026-12-19", "2027-01-11", "2027-01-31"]) {
        expect(req(imperial({ isOffCampus: true, eventDate }), "imperial.activity-proposal")!.dueDate).toBe("2026-11-13");
      }
      expect(req(imperial({ isOffCampus: true, eventDate: "2026-12-18" }), "imperial.activity-proposal")!.dueDate).toBe("2026-11-27");
      expect(req(imperial({ isOffCampus: true, eventDate: "2027-02-01" }), "imperial.activity-proposal")!.dueDate).toBe("2027-01-11");
      // The cut-off never makes a deadline later.
      expect(req(imperial({ isInternational: true, eventDate: "2026-12-19" }), "imperial.activity-proposal")!.dueDate).toBe("2026-10-19");
    });

    it("asks whether a plain off-campus activity is really a trip", () => {
      expect(noticeIds(imperial({ isOffCampus: true }))).toContain("imperial.trip-check");
      expect(noticeIds(imperial({ isOffCampus: true, isOvernight: true }))).not.toContain("imperial.trip-check");
      // An on-campus proposal on the 3-week timeframe is asked about a Union venue; a longer one is not.
      expect(noticeIds(imperial({ isLargePerformance: true }))).toContain("imperial.union-venue-check");
      expect(noticeIds(imperial({ isLargePerformance: true, isOffCampus: true }))).not.toContain("imperial.union-venue-check");
      expect(noticeIds(imperial({ hasExternalSpeaker: true }))).not.toContain("imperial.union-venue-check");
      expect(noticeIds(imperial({}))).not.toContain("imperial.union-venue-check");
    });
  });

  it("points sales at SUMS and warns about outside ticketing", () => {
    expect(noticeIds(imperial({ sellsMerch: true }))).toContain("imperial.sums");
    expect(noticeIds(imperial({ isTicketed: true }))).not.toContain("imperial.external-ticketing");
    const external = evaluate(imperial({ isTicketed: true, usesExternalTicketing: true }), { today: TODAY });
    expect(external.notices.find((n) => n.id === "imperial.external-ticketing")?.tone).toBe("warning");
  });

  it("cites a source for room booking and contracts, and labels coach checks as a policy check", () => {
    const room = req(imperial({ needsRoomBooking: true }), "imperial.room-booking")!;
    expect(room).toMatchObject({ confidence: "verified", leadWorkingDays: 5, dueDate: "2027-03-05" });
    expect(room.source).not.toBeNull();
    const coach = req(imperial({ hasExternalCoach: true }), "imperial.external-coach")!;
    expect(coach).toMatchObject({ confidence: "policy-check", dueDate: null });
    const result = evaluate(imperial({ hasContractOrSponsorship: true }), { today: TODAY });
    expect(result.notices.find((n) => n.id === "imperial.contracts")).toMatchObject({ confidence: "verified" });
  });

  it("never marks a requirement verified without a source", () => {
    const all = Object.fromEntries(FACT_FLAGS.map((f) => [f, true]));
    for (const facts of [imperial({ ...all, headcount: 200 }), exeter({ ...all, headcount: 200 }), exeter(all, "au")]) {
      const result = evaluate(facts, { today: TODAY, spendGbp: 5000 });
      for (const item of [...result.requirements, ...result.notices.filter((n) => !n.id.startsWith("core."))]) {
        if (item.confidence === "verified") expect(item.source, item.id).not.toBeNull();
      }
    }
  });

  it("skips the winter closure when counting back working days", () => {
    // Event Wed 6 Jan 2027: 5 and 4 Jan (2), then the College closure and the Union's announced
    // staff break from 18 Dec, then 17, 16 and 15 Dec (5).
    expect(req(imperial({ needsRoomBooking: true, eventDate: "2027-01-06" }), "imperial.room-booking")!.dueDate).toBe("2026-12-15");
    expect(subtractWorkingDays("2027-01-06", 5)).toBe("2026-12-29"); // without closures
  });
});

describe("University of Exeter Students' Guild", () => {
  it("leaves a small campus social to the Annual RA", () => {
    const result = evaluate(exeter({ estimatedSpendGbp: 220, headcount: 35 }), { today: TODAY });
    expect(result.requirements).toEqual([]);
    expect(result.notices.map((n) => n.id)).toEqual(["exeter.annual-ra"]);
    expect(result.status).toBe("ready");
  });

  it("asks about new hazards instead of assuming Annual RA cover", () => {
    const facts = exeter({ introducesNewHazards: true });
    expect(ids(facts)).toEqual(["exeter.new-hazards"]);
    expect(noticeIds(facts)).not.toContain("exeter.annual-ra");
    expect(req(facts, "exeter.new-hazards")?.confidence).toBe("policy-check");
  });

  describe("Individual Event RA lead time (highest match wins)", () => {
    it.each<[string, Partial<EventFacts>, number | null, string | null]>([
      ["overnight outside Exeter", { isOvernight: true, isOffCampus: true }, 20, "2027-02-12"],
      ["international", { isInternational: true }, 20, "2027-02-12"],
      ["overnight on campus", { isOvernight: true }, null, null],
      ["day trip off campus", { isOffCampus: true }, null, null],
      ["external speaker", { hasExternalSpeaker: true }, 15, "2027-02-19"],
      ["large performance", { isLargePerformance: true }, 15, "2027-02-19"],
      ["adventure activity", { isAdventureActivity: true }, 10, "2027-02-26"],
      ["150 attendees", { headcount: 150 }, null, null],
      ["151 attendees", { headcount: 151 }, 10, "2027-02-26"],
      ["speaker + 180 guests", { hasExternalSpeaker: true, headcount: 180 }, 15, "2027-02-19"],
      ["overnight + speaker + adventure", { isOvernight: true, isOffCampus: true, hasExternalSpeaker: true, isAdventureActivity: true }, 20, "2027-02-12"],
    ])("%s -> %s working days", (_, over, days, due) => {
      const ra = req(exeter(over), "exeter.individual-ra");
      expect(ra?.leadWorkingDays ?? null).toBe(days);
      expect(ra?.dueDate ?? null).toBe(due);
      expect(individualRaTier(exeter(over))?.days ?? null).toBe(days);
    });

    it("requires Events Training and warns about RA sharing whenever an Individual RA is needed", () => {
      const facts = exeter({ hasExternalSpeaker: true });
      expect(ids(facts)).toEqual(["exeter.events-training", "exeter.individual-ra"]);
      expect(noticeIds(facts)).toContain("exeter.ra-sharing");
      expect(req(facts, "exeter.individual-ra")?.action).toMatch(/Emailed risk assessments are not reviewed/);
    });

    it("asks for the emergency contact roster only on the 20-day tier", () => {
      const overnight = exeter({ isOvernight: true, isOffCampus: true });
      expect(req(overnight, "exeter.individual-ra")?.action).toMatch(/emergency contact roster/);
      expect(noticeIds(overnight)).toContain("exeter.roster");
      expect(req(exeter({ hasExternalSpeaker: true }), "exeter.individual-ra")?.action).not.toMatch(/roster/);
    });

    it("excludes the Christmas closure", () => {
      const ra = req(exeter({ hasExternalSpeaker: true, eventDate: "2027-01-11" }), "exeter.individual-ra")!;
      expect(ra.dueDate).toBe("2026-12-10");
    });
  });

  describe("Event Budget threshold (> £500, strict)", () => {
    it.each([
      [499.99, false],
      [500, false],
      [500.01, true],
      [501, true],
    ])("£%s -> required: %s", (spend, required) => {
      expect(ids(exeter(), spend).includes("exeter.event-budget")).toBe(required);
    });

    it("is kept on file by default and submitted upfront for performances and trips abroad", () => {
      expect(req(exeter(), "exeter.event-budget", 600)).toMatchObject({ system: "Club records", dueDate: null });
      expect(req(exeter({ isLargePerformance: true }), "exeter.event-budget", 600)).toMatchObject({
        system: "my.exeterguild.com",
        dueDate: "2027-02-19",
      });
      expect(req(exeter({ isInternational: true }), "exeter.event-budget", 600)?.dueDate).toBe("2027-02-12");
    });
  });

  it("holds FIXR listing until the Activities Team approves an event that needs its own risk assessment", () => {
    const facts = exeter({ isTicketed: true, hasExternalSpeaker: true });
    expect(ids(facts)).toContain("exeter.ticketing-approval");
    expect(evaluate(facts, { today: TODAY }).notices.find((n) => n.id === "exeter.fixr")?.tone).toBe("warning");
    expect(ids(exeter())).not.toContain("exeter.ticketing-approval");
  });

  it("lets an event covered by the annual risk assessment go straight on FIXR", () => {
    const facts = exeter({ isTicketed: true });
    expect(ids(facts)).not.toContain("exeter.ticketing-approval");
    expect(noticeIds(facts)).toContain("exeter.fixr-annual");
  });

  it("holds the FIXR listing when the annual risk assessment does not cover new hazards", () => {
    const facts = exeter({ isTicketed: true, introducesNewHazards: true });
    expect(noticeIds(facts)).toContain("exeter.fixr-new-hazards");
    expect(noticeIds(facts)).not.toContain("exeter.fixr-annual");
  });

  describe("payment route (expenses over £100 go another way, strict)", () => {
    it.each([
      [100, "exeter.expense-claim"],
      [100.01, "exeter.direct-payment"],
    ])("£%s -> %s", (spend, route) => {
      expect(evaluate(exeter(), { today: TODAY, spendGbp: spend }).payment.id).toBe(route);
    });

    it("routes any supplier invoice to direct payment", () => {
      expect(evaluate(exeter({ hasSupplierInvoice: true }), { today: TODAY, spendGbp: 20 }).payment.id).toBe("exeter.direct-payment");
    });

    it("cites no Guild source for Athletic Union clubs", () => {
      expect(evaluate(exeter({}, "au"), { today: TODAY, spendGbp: 500 }).payment.source).toBeNull();
    });
  });

  it("requires Guild consultation before contracts or sponsorship", () => {
    expect(ids(exeter({ hasContractOrSponsorship: true }))).toEqual(["exeter.contracts"]);
  });

  describe("Athletic Union", () => {
    const facts = exeter({ isOvernight: true, isOffCampus: true, isTicketed: true }, "au");
    it("puts the AU warning first", () => {
      const result = evaluate(facts, { today: TODAY });
      expect(result.notices[0]).toMatchObject({ id: "exeter.au", tone: "warning" });
      expect(result.bodyId).toBe("au");
    });
    it("downgrades every Guild-derived requirement to a policy check", () => {
      const result = evaluate(facts, { today: TODAY });
      expect(result.requirements.length).toBeGreaterThan(0);
      for (const r of result.requirements) expect(r.confidence).toBe("policy-check");
    });
    it("shows no AU warning for Guild societies", () => {
      expect(noticeIds(exeter({ isOvernight: true, isOffCampus: true }))).not.toContain("exeter.au");
      expect(req(exeter({ hasExternalSpeaker: true }), "exeter.individual-ra")?.confidence).toBe("verified");
    });
  });
});

describe("input guards", () => {
  it("throws on a non-finite or negative spend instead of reporting nothing required", () => {
    expect(() => evaluate(imperial(), { today: TODAY, spendGbp: Number.NaN })).toThrow(RangeError);
    expect(() => evaluate(imperial(), { today: TODAY, spendGbp: -1 })).toThrow(RangeError);
  });

  it("throws when today is not an ISO date", () => {
    expect(() => evaluate(imperial(), { today: "23/12/2026" })).toThrow(RangeError);
  });

  it("skips the winter closure at the end of 2028", () => {
    const due = req(imperial({ eventDate: "2028-12-29", needsRoomBooking: true }), "imperial.room-booking")?.dueDate;
    // The event falls inside the closure, so the count starts from the last working day before it.
    expect(due).toBe(workingDayDeadline("2028-12-29", IMPERIAL.roomBookingLeadDays, getRulebook("imperial")!.calendar));
    expect(due).toBe("2028-12-14");
  });

  it("gives a weekend event the full working-day notice, matching a tracked request", () => {
    const room = getProcess("imperial.room-booking")!;
    for (const eventDate of ["2027-03-13", "2027-03-14", "2027-03-15", "2027-05-03", "2028-12-29"]) {
      const due = req(imperial({ eventDate, needsRoomBooking: true }), "imperial.room-booking")?.dueDate;
      const calendar = getRulebook("imperial")!.calendar;
      expect(due, eventDate).toBe(trackRequest(room, { status: "preparing", neededBy: eventDate, submittedOn: null }, "2026-01-05", calendar).submitBy);
      expect(addWorkingDays(due!, IMPERIAL.roomBookingLeadDays, calendar) <= eventDate, eventDate).toBe(true);
    }
    expect(req(imperial({ eventDate: "2027-03-13", needsRoomBooking: true }), "imperial.room-booking")?.dueDate).toBe("2027-03-05");
  });
});

describe("readiness status", () => {
  const facts = imperial({ isOffCampus: true }); // due 2027-02-19
  const at = (today: string, statuses = {}) => evaluate(facts, { today, statuses }).status;

  it("is action_required up to and including the due date", () => {
    expect(at("2027-02-18")).toBe("action_required");
    expect(at("2027-02-19")).toBe("action_required");
  });
  it("is deadline_at_risk the day after the due date", () => expect(at("2027-02-20")).toBe("deadline_at_risk"));
  it("stays action_required for drafted items", () =>
    expect(at("2027-02-01", { "imperial.activity-proposal": "drafted" })).toBe("action_required"));
  it.each(["submitted", "approved"])("is ready once everything is %s, even after the deadline", (status) =>
    expect(at("2027-03-01", { "imperial.activity-proposal": status })).toBe("ready"),
  );

  it("reports the earliest outstanding due date", () => {
    const both = imperial({ isOffCampus: true, needsRoomBooking: true });
    expect(evaluate(both, { today: TODAY }).nextDueDate).toBe("2027-02-19");
    expect(
      evaluate(both, { today: TODAY, statuses: { "imperial.activity-proposal": "submitted" } }).nextDueDate,
    ).toBe("2027-03-05");
  });

  it("asks for a date when lead times cannot be computed", () => {
    const result = evaluate(imperial({ isOffCampus: true, eventDate: null }), { today: TODAY });
    expect(result.notices[0].id).toBe("core.no-date");
    expect(result.requirements[0].dueDate).toBeNull();
    expect(result.status).toBe("action_required");
  });

  it("warns about past dates and dates beyond the verified bank-holiday table", () => {
    expect(noticeIds(imperial({ eventDate: "2027-01-05" }))).toContain("core.past-date");
    expect(noticeIds(imperial({ isOffCampus: true, eventDate: "2029-03-01" }))).toContain("core.calendar-coverage");
    expect(noticeIds(imperial({ isOffCampus: true }))).not.toContain("core.calendar-coverage");
  });

  it("is deterministic", () => {
    const ctx = { today: TODAY, spendGbp: 750 };
    expect(evaluate(facts, ctx)).toEqual(evaluate(facts, ctx));
  });
});
