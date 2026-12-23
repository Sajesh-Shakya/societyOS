import { summariseBudget } from "./budget";
import { MAX_BUDGET_ITEMS, MAX_RISK_ITEMS, type BudgetItem, type EventFacts, type FactFlag, type PlanContent } from "./event";
import { normaliseFacts } from "./extraction";
import { generateFaqs } from "./faq";
import { roundGbp } from "./money";
import { starterRiskItems } from "./risk-library";

export const UNITEMISED_LABEL = "Other costs (not itemised)";

/** Unticking a flag also unticks the flags that imply it, so `normaliseFacts` does not tick it again. */
export function setFlag(facts: EventFacts, flag: FactFlag, value: boolean): EventFacts {
  const next = { ...facts, [flag]: value };
  if (flag === "isTicketed" && !value) next.usesExternalTicketing = false;
  if (flag === "isOffCampus" && !value) next.isInternational = false;
  return next;
}

/** Keeps the cost lines at least as high as the confirmed spend by adjusting one balancing line. */
function reconcileSpend(items: BudgetItem[], facts: EventFacts): BudgetItem[] {
  const rest = items.filter((i) => !(i.kind === "expense" && i.label === UNITEMISED_LABEL));
  const gap = roundGbp(facts.estimatedSpendGbp - summariseBudget(rest, facts.headcount).expenses);
  if (gap <= 0 || rest.length >= MAX_BUDGET_ITEMS) return rest;
  return [...rest, { kind: "expense", basis: "fixed", label: UNITEMISED_LABEL, amountGbp: gap, isTicket: false }];
}

/**
 * Applies confirmed or edited facts to a plan so everything derived from them agrees: the ticket
 * line, the cost total the thresholds are tested against, starter hazards for newly ticked
 * activities, and the FAQs. Hazards and budget lines the committee wrote are never removed.
 */
export function applyFacts(content: PlanContent, edited: EventFacts, opts: { reconcileSpend?: boolean } = {}): PlanContent {
  const prev = content.facts;
  const facts = normaliseFacts(edited);

  let budgetItems = content.budgetItems;
  if (facts.ticketPriceGbp !== prev.ticketPriceGbp) {
    budgetItems = budgetItems.map((i) => (i.kind === "income" && i.isTicket ? { ...i, amountGbp: facts.ticketPriceGbp } : i));
  }
  if (opts.reconcileSpend || facts.estimatedSpendGbp !== prev.estimatedSpendGbp) budgetItems = reconcileSpend(budgetItems, facts);

  const known = new Set(content.riskItems.map((r) => r.hazard));
  const before = new Set(starterRiskItems(prev).map((r) => r.hazard));
  const added = starterRiskItems(facts).filter((r) => !known.has(r.hazard) && !before.has(r.hazard));
  const riskItems = [...content.riskItems, ...added].slice(0, MAX_RISK_ITEMS);

  const next = { ...content, facts, budgetItems, riskItems };
  return { ...next, faqItems: generateFaqs(next) };
}
