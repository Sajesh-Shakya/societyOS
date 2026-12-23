import type { BudgetItem } from "./event";
import { roundGbp } from "./money";

export interface BudgetSummary {
  income: number;
  expenses: number;
  /** Income minus expenses at the target headcount. Negative is a deficit. */
  net: number;
  fixedCosts: number;
  perHeadCost: number;
  /** Income that does not come from the ticket line. */
  otherIncome: number;
  ticketPrice: number;
  /** Paying attendees needed to cover costs. Null when no headcount can break even. */
  breakEvenHeadcount: number | null;
}

export const lineTotal = (item: BudgetItem, headcount: number): number =>
  roundGbp(item.basis === "per_head" ? item.amountGbp * headcount : item.amountGbp);

/**
 * Ticket price overrides the `isTicket` line when given, so the calculator can ask "what if £12?".
 * Break-even solves: n * ticket + otherIncome(n) >= fixed + n * perHeadCost.
 */
export function summariseBudget(items: readonly BudgetItem[], headcount: number, ticketPriceGbp?: number): BudgetSummary {
  const ticketLine = items.find((i) => i.kind === "income" && i.isTicket);
  const ticketPrice = roundGbp(ticketPriceGbp ?? ticketLine?.amountGbp ?? 0);

  let fixedCosts = 0;
  let perHeadCost = 0;
  let fixedIncome = 0;
  let perHeadIncome = 0;
  for (const item of items) {
    if (item === ticketLine) continue;
    if (item.kind === "expense") {
      if (item.basis === "per_head") perHeadCost += item.amountGbp;
      else fixedCosts += item.amountGbp;
    } else if (item.basis === "per_head") perHeadIncome += item.amountGbp;
    else fixedIncome += item.amountGbp;
  }

  const expenses = roundGbp(fixedCosts + perHeadCost * headcount);
  const otherIncome = roundGbp(fixedIncome + perHeadIncome * headcount);
  const income = roundGbp(otherIncome + ticketPrice * headcount);

  const margin = roundGbp(ticketPrice + perHeadIncome - perHeadCost);
  const gap = roundGbp(fixedCosts - fixedIncome);
  let breakEvenHeadcount: number | null;
  // With a loss on every attendee, more people only deepen it: break-even exists only at zero.
  if (gap <= 0) breakEvenHeadcount = margin < 0 && gap === 0 ? null : 0;
  else if (margin <= 0) breakEvenHeadcount = null;
  else breakEvenHeadcount = Math.ceil(gap / margin - 1e-9);

  return {
    income,
    expenses,
    net: roundGbp(income - expenses),
    fixedCosts: roundGbp(fixedCosts),
    perHeadCost: roundGbp(perHeadCost),
    otherIncome,
    ticketPrice,
    breakEvenHeadcount,
  };
}
