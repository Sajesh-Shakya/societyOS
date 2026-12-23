import { describe, expect, it } from "vitest";
import { summariseBudget } from "./budget";
import { emptyFacts, type PlanContent } from "./event";
import { applyFacts, setFlag, UNITEMISED_LABEL } from "./plan-edit";
import { starterRiskItems } from "./risk-library";

const facts = { ...emptyFacts("imperial", "icu"), title: "Social", headcount: 40, estimatedSpendGbp: 300, ticketPriceGbp: 5, isTicketed: true };
const plan: PlanContent = {
  facts,
  riskItems: starterRiskItems(facts),
  budgetItems: [
    { kind: "expense", basis: "fixed", label: "Room hire", amountGbp: 300, isTicket: false },
    { kind: "income", basis: "per_head", label: "Tickets", amountGbp: 5, isTicket: true },
  ],
  faqItems: [],
};
const expenses = (p: PlanContent) => summariseBudget(p.budgetItems, p.facts.headcount).expenses;

describe("applyFacts", () => {
  it("adds a balancing cost line when the confirmed spend exceeds the itemised costs", () => {
    const next = applyFacts(plan, { ...facts, estimatedSpendGbp: 800 });
    expect(expenses(next)).toBe(800);
    expect(next.budgetItems.find((i) => i.label === UNITEMISED_LABEL)?.amountGbp).toBe(500);
    expect(expenses(applyFacts(next, { ...next.facts, estimatedSpendGbp: 400 }))).toBe(400);
    expect(expenses(applyFacts(next, { ...next.facts, estimatedSpendGbp: 100 }))).toBe(300);
  });

  it("itemises an unitemised spend when asked to reconcile", () => {
    const bare = { ...plan, budgetItems: [], facts: { ...facts, estimatedSpendGbp: 650 } };
    expect(expenses(applyFacts(bare, bare.facts))).toBe(0);
    expect(expenses(applyFacts(bare, bare.facts, { reconcileSpend: true }))).toBe(650);
  });

  it("leaves a deleted balancing line alone when an unrelated fact changes", () => {
    const high = { ...plan, facts: { ...facts, estimatedSpendGbp: 800 } };
    expect(expenses(applyFacts(high, { ...high.facts, title: "Renamed" }))).toBe(300);
  });

  it("carries a corrected ticket price into the ticket line and the FAQ", () => {
    const next = applyFacts(plan, { ...facts, ticketPriceGbp: 8 });
    expect(next.budgetItems.find((i) => i.isTicket)?.amountGbp).toBe(8);
    expect(next.faqItems.find((f) => f.question === "How much does it cost?")?.answer).toContain("£8");
  });

  it("adds starter hazards for a newly ticked activity without restoring deleted ones", () => {
    const trimmed = { ...plan, riskItems: plan.riskItems.slice(1) };
    const next = applyFacts(trimmed, { ...facts, isOvernight: true });
    expect(next.riskItems.map((r) => r.hazard)).toContain("Member lost or separated overnight");
    expect(next.riskItems.map((r) => r.hazard)).not.toContain(plan.riskItems[0].hazard);
    expect(applyFacts(next, { ...next.facts, isOvernight: false }).riskItems).toHaveLength(next.riskItems.length);
  });

  it("drops outside ticketing when ticket sales are unticked", () => {
    const fixr = { ...facts, usesExternalTicketing: true };
    expect(applyFacts(plan, setFlag(fixr, "isTicketed", false)).facts).toMatchObject({ isTicketed: false, usesExternalTicketing: false });
    const abroad = { ...facts, isOffCampus: true, isInternational: true };
    expect(applyFacts(plan, setFlag(abroad, "isOffCampus", false)).facts).toMatchObject({ isOffCampus: false, isInternational: false });
  });
});
