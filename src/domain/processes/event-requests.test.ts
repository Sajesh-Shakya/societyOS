import { describe, expect, it } from "vitest";
import { emptyFacts, type EventFacts } from "../event";
import { evaluate } from "../rules/evaluate";
import { getRulebook } from "../rules/registry";
import { IMPERIAL, proposalLead } from "../rules/rulebooks/imperial";
import { checklistAfterRequest, eventRequestTitle, requestAfterEvent, suggestRequests, type LinkedRequest } from "./event-requests";
import { getProcess } from "./registry";
import { leadFor, submitByFor, trackRequest } from "./request";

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

describe("winter cut-off", () => {
  const proposal = getProcess("imperial.activity-proposal")!;
  const [cutoff] = IMPERIAL.proposalCutoffs;

  it("uses the Union's dated cut-off for a date inside the window, and the lead time either side", () => {
    expect(submitByFor(proposal, "2027-01-15")).toBe(cutoff.dueBy);
    expect(submitByFor(proposal, cutoff.from)).toBe(cutoff.dueBy);
    expect(submitByFor(proposal, cutoff.to)).toBe(cutoff.dueBy);
    expect(submitByFor(proposal, "2026-12-18") > cutoff.dueBy).toBe(true);
    expect(submitByFor(proposal, "2027-02-01") > cutoff.dueBy).toBe(true);
  });

  it("keeps the lead time when it is earlier than the cut-off", () => {
    // Two months before 19 December is already before 13 November.
    expect(submitByFor(proposal, "2026-12-19", "large-or-international") < cutoff.dueBy).toBe(true);
  });

  it("matches the event plan for a January trip, so the tracker never says to submit after the cut-off", () => {
    const calendar = getRulebook("imperial")!.calendar;
    for (const eventDate of ["2026-12-19", "2027-01-15", "2027-01-31", "2027-02-01"]) {
      const facts = imperial({ isOffCampus: true, eventDate });
      const evaluation = evaluate(facts, { today: "2026-10-01" });
      const [n] = suggestRequests(facts, evaluation).needed;
      const tracked = trackRequest(proposal, { status: "preparing", neededBy: n.neededBy, submittedOn: null, variant: n.variant }, "2026-10-01", calendar);
      expect(tracked.submitBy, eventDate).toBe(evaluation.requirements[0].dueDate);
    }
  });

  it("applies only to the process that has it", () => {
    expect(getProcess("imperial.room-booking")!.cutoffs).toBeUndefined();
    expect(submitByFor(getProcess("imperial.room-booking")!, "2027-01-15")).toBe("2027-01-08");
  });
});

describe("requestAfterEvent", () => {
  const request = (over: Partial<LinkedRequest> = {}): LinkedRequest => ({ processId: "imperial.activity-proposal", status: "preparing", neededBy: "2027-06-11", variant: "", submittedOn: null, ...over });
  const after = (r: LinkedRequest, facts: EventFacts, checklist?: "todo" | "drafted" | "submitted" | "approved") =>
    requestAfterEvent(r, facts, plan(facts), checklist, TODAY);

  it("approves a submitted request when its checklist row is ticked approved, and nothing else", () => {
    const facts = imperial({ isOffCampus: true, eventDate: "2027-05-07" });
    const submitted = request({ status: "submitted", submittedOn: "2027-03-01" });
    // The status moves; the submitted date and the dates it was sent with are history and stay.
    expect(after(submitted, facts, "approved")).toEqual({ status: "approved" });
    expect(after(submitted, facts, "submitted")).toBeNull();
    expect(after(submitted, facts, "todo")).toBeNull();
    expect(after(submitted, facts)).toBeNull();
    // A decision already recorded on the request is never overwritten from the checklist.
    for (const status of ["approved", "changes_requested", "closed"] as const) {
      expect(after(request({ status, submittedOn: "2027-03-01" }), facts, "approved")).toBeNull();
    }
    // A request the event no longer needs is left alone.
    expect(after(request({ processId: "imperial.room-booking", status: "submitted", submittedOn: "2027-03-01" }), imperial({ isOffCampus: true }), "approved")).toBeNull();
  });

  it("changes nothing when the request already matches the event", () => {
    expect(after(request(), imperial({ isOffCampus: true }))).toBeNull();
  });

  it("follows a moved event date and a changed lead-time case", () => {
    expect(after(request(), imperial({ isOffCampus: true, eventDate: "2027-05-07" }))).toEqual({ neededBy: "2027-05-07" });
    expect(after(request(), imperial({ isOffCampus: true, isInternational: true }))).toEqual({ variant: "large-or-international" });
    expect(after(request({ variant: "uk-trip" }), imperial({ isOffCampus: true }))).toEqual({ variant: "" });
    // A Union venue cannot be read from the facts: the case picked by hand stays until a longer one applies.
    expect(after(request({ variant: "union-venue" }), imperial({ isOffCampus: true }))).toBeNull();
    expect(after(request({ variant: "union-venue" }), imperial({ isOffCampus: true, hasExternalSpeaker: true }))).toEqual({ variant: "external-speaker" });
  });

  it("keeps a date already on the request when the event has none", () => {
    expect(after(request(), imperial({ isOffCampus: true, eventDate: null }))).toBeNull();
    expect(after(request({ processId: "imperial.food", neededBy: "2027-03-01" }), imperial({ eventDate: null, title: "Renamed" }))).toBeNull();
  });

  it("moves with a checklist row marked submitted or approved, but not drafted", () => {
    expect(after(request(), imperial({ isOffCampus: true }), "submitted")).toEqual({ status: "submitted", submittedOn: TODAY });
    expect(after(request(), imperial({ isOffCampus: true }), "approved")).toEqual({ status: "approved", submittedOn: TODAY });
    expect(after(request(), imperial({ isOffCampus: true }), "drafted")).toBeNull();
  });

  it("leaves a request alone once the Union has answered it", () => {
    for (const status of ["changes_requested", "approved", "closed"] as const) {
      expect(after(request({ status, submittedOn: "2027-01-02" }), imperial({ isOffCampus: true, eventDate: "2027-05-07" }), "approved")).toBeNull();
    }
  });

  it("takes a rejected request up again only when its checklist row is ticked as sent again", () => {
    const rejected = request({ status: "rejected", submittedOn: "2027-01-02" });
    const moved = imperial({ isOffCampus: true, eventDate: "2027-05-07" });
    expect(after(rejected, moved, "submitted")).toEqual({ status: "submitted", submittedOn: TODAY });
    expect(after(rejected, moved, "approved")).toEqual({ status: "approved", submittedOn: TODAY });
    for (const row of ["todo", "drafted", undefined] as const) expect(after(rejected, moved, row)).toBeNull();
  });

  it("dates an optional request by the event and keeps its own case", () => {
    const food = request({ processId: "imperial.food", neededBy: "2027-06-11" });
    expect(after(food, imperial({ eventDate: "2027-05-07" }), "submitted")).toEqual({ neededBy: "2027-05-07" });
  });

  it("gives a patch that puts the tracker back on the plan's deadline", () => {
    const facts = imperial({ isOffCampus: true, isOvernight: true, eventDate: "2027-05-08" });
    const evaluation = evaluate(facts, { today: TODAY });
    const patch = requestAfterEvent(request(), facts, suggestRequests(facts, evaluation), undefined, TODAY)!;
    const tracked = trackRequest(getProcess("imperial.activity-proposal")!, { ...request(), ...patch }, TODAY, getRulebook("imperial")!.calendar);
    expect(tracked.submitBy).toBe(evaluation.requirements[0].dueDate);
  });
});

describe("checklistAfterRequest", () => {
  const evaluation = evaluate(imperial({ needsRoomBooking: true }), { today: TODAY });
  const row = (status: "todo" | "drafted" | "submitted" | "approved") => ({ requirementId: "imperial.room-booking", ownerRole: "treasurer" as const, status, notes: "Asked Sam" });

  it("marks the checklist row when the request is submitted or approved", () => {
    expect(checklistAfterRequest("imperial.room-booking", "submitted", evaluation, undefined)).toEqual({ requirementId: "imperial.room-booking", ownerRole: "secretary", status: "submitted", notes: "" });
    expect(checklistAfterRequest("imperial.room-booking", "approved", evaluation, row("submitted"))).toEqual({ ...row("approved") });
  });

  it("keeps the owner and notes already on the row", () => {
    expect(checklistAfterRequest("imperial.room-booking", "submitted", evaluation, row("todo"))).toMatchObject({ ownerRole: "treasurer", notes: "Asked Sam" });
  });

  it("goes back to drafted when the union asks for changes, and to to-do when the request is reopened", () => {
    expect(checklistAfterRequest("imperial.room-booking", "changes_requested", evaluation, row("submitted"))?.status).toBe("drafted");
    expect(checklistAfterRequest("imperial.room-booking", "preparing", evaluation, row("submitted"))?.status).toBe("todo");
    expect(checklistAfterRequest("imperial.room-booking", "preparing", evaluation, row("drafted"))).toBeNull();
  });

  it("puts a rejected submission back to do, keeping its owner and notes", () => {
    expect(checklistAfterRequest("imperial.room-booking", "rejected", evaluation, row("submitted"))?.status).toBe("todo");
    expect(checklistAfterRequest("imperial.room-booking", "rejected", evaluation, row("approved"))?.status).toBe("todo");
    expect(checklistAfterRequest("imperial.room-booking", "rejected", evaluation, row("drafted"))).toBeNull();
  });

  it("changes nothing when already in step, for a closed request, or for a submission the plan does not require", () => {
    expect(checklistAfterRequest("imperial.room-booking", "submitted", evaluation, row("submitted"))).toBeNull();
    expect(checklistAfterRequest("imperial.room-booking", "preparing", evaluation, undefined)).toBeNull();
    expect(checklistAfterRequest("imperial.room-booking", "rejected", evaluation, row("todo"))).toBeNull();
    expect(checklistAfterRequest("imperial.room-booking", "closed", evaluation, row("submitted"))).toBeNull();
    expect(checklistAfterRequest("imperial.food", "submitted", evaluation, undefined)).toBeNull();
  });

  it("keeps a row the plan no longer needs in step, so a rejection is not read as a resubmission later", () => {
    const hidden = evaluate(imperial({ needsRoomBooking: false }), { today: TODAY });
    expect(checklistAfterRequest("imperial.room-booking", "rejected", hidden, row("submitted"))).toEqual({ ...row("todo") });
    expect(checklistAfterRequest("imperial.room-booking", "rejected", hidden, undefined)).toBeNull();
  });
});
