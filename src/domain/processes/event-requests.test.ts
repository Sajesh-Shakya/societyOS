import { describe, expect, it } from "vitest";
import { emptyFacts, type EventFacts } from "../event";
import { evaluate } from "../rules/evaluate";
import { getRulebook } from "../rules/registry";
import { IMPERIAL, proposalLead } from "../rules/rulebooks/imperial";
import { eventRequestTitle, suggestRequests } from "./event-requests";
import { getProcess } from "./registry";
import { leadFor, trackRequest } from "./request";

const TODAY = "2027-01-04";
const imperial = (over: Partial<EventFacts> = {}): EventFacts => ({ ...emptyFacts("imperial", "icu"), eventDate: "2027-06-11", ...over });
const plan = (facts: EventFacts, spendGbp?: number) => suggestRequests(facts, evaluate(facts, { today: TODAY, ...(spendGbp === undefined ? {} : { spendGbp }) }));
const ids = (facts: EventFacts, spendGbp?: number) => plan(facts, spendGbp).needed.map((n) => n.processId);

describe("suggestRequests", () => {
  it("needs nothing for a small free on-campus meeting", () => {
    expect(plan(imperial()).needed).toEqual([]);
    expect(plan(imperial()).optional.length).toBe(8);
  });

  it("maps each rulebook submission onto its process", () => {
    expect(ids(imperial({ isOffCampus: true }))).toEqual(["imperial.activity-proposal"]);
    expect(ids(imperial({ needsRoomBooking: true }))).toEqual(["imperial.room-booking"]);
    expect(ids(imperial({ isTicketed: true }))).toEqual(["imperial.event-budget", "imperial.tickets"]);
    expect(ids(imperial({ hasExternalSpeaker: true }))).toEqual(["imperial.activity-proposal", "imperial.external-speaker"]);
    expect(ids(imperial({ hasExternalCoach: true }))).toEqual(["imperial.coaches"]);
  });

  it("only ever suggests processes that exist, once each, with a reason", () => {
    const everything = imperial({
      headcount: 150, estimatedSpendGbp: 2000, isTicketed: true, sellsMerch: true, isOffCampus: true, isOvernight: true, isInternational: true,
      hasExternalSpeaker: true, needsRoomBooking: true, hasExternalCoach: true, hasSupplierInvoice: true, hasContractOrSponsorship: true,
    });
    const { needed, optional } = plan(everything);
    const all = [...needed.map((n) => n.processId), ...optional.map((o) => o.processId)];
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(getProcess(id), id).toBeDefined();
    for (const n of needed) expect(n.because.length, n.processId).toBeGreaterThan(0);
    expect(needed.map((n) => n.processId)).toEqual([
      "imperial.activity-proposal", "imperial.event-budget", "imperial.room-booking", "imperial.external-speaker",
      "imperial.tickets", "imperial.coaches", "imperial.purchase-order",
    ]);
  });

  it("picks the proposal case with the same lead time the rulebook uses", () => {
    const cases: Array<[Partial<EventFacts>, string]> = [
      [{ isOffCampus: true }, ""],
      [{ isOffCampus: true, isOvernight: true }, "uk-trip"],
      [{ hasExternalSpeaker: true }, "external-speaker"],
      [{ hasExternalSpeaker: true, isOvernight: true }, "external-speaker"],
      [{ isInternational: true }, "large-or-international"],
      [{ headcount: IMPERIAL.largeEventHeadcount, isOffCampus: true }, "large-or-international"],
      [{ headcount: IMPERIAL.largeEventHeadcount - 1, isOffCampus: true }, ""],
      [{ headcount: 200, hasExternalSpeaker: true, isOvernight: true }, "large-or-international"],
    ];
    const proposal = getProcess("imperial.activity-proposal")!;
    for (const [over, variant] of cases) {
      const facts = imperial(over);
      const suggestion = plan(facts).needed.find((n) => n.processId === "imperial.activity-proposal")!;
      expect(suggestion.variant, JSON.stringify(over)).toBe(variant);
      expect(leadFor(proposal, suggestion.variant), JSON.stringify(over)).toEqual({ calendar: proposalLead(facts).lead });
    }
  });

  it("gives a tracked request the same deadline as the event plan", () => {
    const calendar = getRulebook("imperial")!.calendar;
    let compared = 0;
    const overs: Array<Partial<EventFacts>> = [
      { isOffCampus: true }, { isInternational: true }, { hasExternalSpeaker: true }, { needsRoomBooking: true },
      { isOvernight: true, isOffCampus: true }, { isTicketed: true }, { estimatedSpendGbp: 1500 },
    ];
    for (const over of overs) {
      for (const eventDate of ["2027-06-11", "2027-06-12", "2027-05-03"]) {
        const facts = imperial({ ...over, eventDate });
        const evaluation = evaluate(facts, { today: TODAY });
        for (const n of suggestRequests(facts, evaluation).needed) {
          const requirement = evaluation.requirements.find((r) => r.id === n.processId);
          if (!requirement?.dueDate) continue;
          const tracked = trackRequest(getProcess(n.processId)!, { status: "preparing", neededBy: n.neededBy, submittedOn: null, variant: n.variant }, TODAY, calendar);
          expect(tracked.submitBy, `${n.processId} ${eventDate}`).toBe(requirement.dueDate);
          compared += 1;
        }
      }
    }
    expect(compared).toBe(overs.length * 3);
  });

  it("dates a request by the event, by the plan, or not at all", () => {
    const facts = imperial({ needsRoomBooking: true, isTicketed: true, estimatedSpendGbp: 50 });
    const evaluation = evaluate(facts, { today: TODAY });
    const by = Object.fromEntries(suggestRequests(facts, evaluation).needed.map((n) => [n.processId, n.neededBy]));
    expect(by["imperial.room-booking"]).toBe("2027-06-11");
    expect(by["imperial.event-budget"]).toBe(evaluation.requirements.find((r) => r.id === "imperial.event-budget")!.dueDate);
    expect(by["imperial.event-budget"]! < "2027-06-11").toBe(true);
    expect(by["imperial.tickets"]).toBe("2027-06-11");
    expect(by["imperial.claim"]).toBeNull();
    expect(plan(imperial({ eventDate: null, needsRoomBooking: true })).needed[0].neededBy).toBeNull();
  });

  it("routes payment by the purchase-order threshold, on both sides", () => {
    const at = (spend: number) => plan(imperial({ estimatedSpendGbp: spend })).needed.filter((n) => ["imperial.purchase-order", "imperial.claim"].includes(n.processId));
    expect(at(0)).toEqual([]);
    expect(at(IMPERIAL.purchaseOrderThresholdGbp - 0.01)).toEqual([{ processId: "imperial.claim", variant: "", because: ["Expense claim"], neededBy: null }]);
    expect(at(IMPERIAL.purchaseOrderThresholdGbp).map((n) => [n.processId, n.neededBy])).toEqual([["imperial.purchase-order", "2027-06-11"]]);
    expect(ids(imperial({ hasSupplierInvoice: true }))).toContain("imperial.purchase-order");
  });

  it("uses the live budget total over the estimate", () => {
    expect(ids(imperial({ estimatedSpendGbp: 50 }), 600)).toEqual(["imperial.event-budget", "imperial.purchase-order"]);
    expect(ids(imperial({ estimatedSpendGbp: 600 }), 50)).toEqual(["imperial.claim"]);
  });

  it("does not offer as optional what is already needed, and offers nothing for other unions", () => {
    const facts = imperial({ isOffCampus: true });
    expect(plan(facts).optional.map((o) => o.processId)).not.toContain("imperial.activity-proposal");
    const exeter = { ...emptyFacts("exeter", "guild"), eventDate: "2027-06-11", isOffCampus: true, isTicketed: true };
    expect(suggestRequests(exeter, evaluate(exeter, { today: TODAY }))).toEqual({ needed: [], optional: [] });
  });
});

describe("eventRequestTitle", () => {
  it("joins the two and stays within 120 characters", () => {
    expect(eventRequestTitle("Room booking", "Spring grading")).toBe("Spring grading: Room booking");
    expect(eventRequestTitle("Room booking", "x".repeat(200)).length).toBe(120);
  });
});
