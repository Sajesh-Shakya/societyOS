import { describe, expect, it } from "vitest";
import { academicYearOf, nextAcademicYear } from "./academic-year";
import { summariseBudget } from "./budget";
import type { BudgetItem } from "./event";
import { formatGbp, roundGbp } from "./money";

const item = (kind: BudgetItem["kind"], basis: BudgetItem["basis"], amountGbp: number, isTicket = false): BudgetItem => ({
  kind,
  basis,
  label: "x",
  amountGbp,
  isTicket,
});

describe("summariseBudget", () => {
  const ball = [
    item("expense", "fixed", 1000),
    item("expense", "per_head", 20),
    item("income", "per_head", 45, true),
    item("income", "fixed", 250),
  ];

  it("totals fixed and per-head lines at the target headcount", () => {
    const s = summariseBudget(ball, 100);
    expect(s).toMatchObject({ expenses: 3000, income: 4750, net: 1750, fixedCosts: 1000, perHeadCost: 20, ticketPrice: 45 });
  });

  it("finds the smallest headcount that covers costs", () => {
    // (1000 - 250) / (45 - 20) = 30 exactly.
    expect(summariseBudget(ball, 100).breakEvenHeadcount).toBe(30);
    // 750 / 24 = 31.25 -> 32.
    expect(summariseBudget(ball, 100, 44).breakEvenHeadcount).toBe(32);
  });

  it("checks break-even is tight: one fewer attendee loses money", () => {
    for (const price of [21, 22.5, 30, 33.33, 45, 60]) {
      const n = summariseBudget(ball, 1, price).breakEvenHeadcount!;
      expect(summariseBudget(ball, n, price).net).toBeGreaterThanOrEqual(0);
      expect(summariseBudget(ball, n - 1, price).net).toBeLessThan(0);
    }
  });

  it("returns null when the ticket does not cover the per-head cost", () => {
    expect(summariseBudget(ball, 100, 20).breakEvenHeadcount).toBeNull();
    expect(summariseBudget(ball, 100, 0).breakEvenHeadcount).toBeNull();
  });

  it("returns null when every attendee loses money and nothing offsets it", () => {
    const items = [{ kind: "expense" as const, basis: "per_head" as const, label: "Snack", amountGbp: 0.1, isTicket: false }];
    expect(summariseBudget(items, 3).net).toBe(-0.3);
    expect(summariseBudget(items, 3).breakEvenHeadcount).toBeNull();
  });

  it("returns 0 when other income already covers fixed costs", () => {
    expect(summariseBudget([item("expense", "fixed", 100), item("income", "fixed", 100)], 10).breakEvenHeadcount).toBe(0);
    expect(summariseBudget([], 10)).toMatchObject({ income: 0, expenses: 0, net: 0, breakEvenHeadcount: 0 });
  });

  it("avoids floating point drift", () => {
    const s = summariseBudget([item("expense", "per_head", 0.1), item("expense", "fixed", 0.2)], 1);
    expect(s.expenses).toBe(0.3);
  });
});

describe("money", () => {
  it("rounds to pence", () => {
    expect(roundGbp(1.005)).toBe(1.01);
    expect(roundGbp(499.994)).toBe(499.99);
  });
  it("formats whole and fractional pounds", () => {
    expect(formatGbp(1250)).toBe("£1,250");
    expect(formatGbp(12.5)).toBe("£12.50");
  });
});

describe("academic year", () => {
  it("rolls over on 1 August", () => {
    expect(academicYearOf("2027-07-31")).toBe("2026/27");
    expect(academicYearOf("2027-08-01")).toBe("2027/28");
    expect(academicYearOf("2027-01-15")).toBe("2026/27");
  });
  it("increments", () => {
    expect(nextAcademicYear("2026/27")).toBe("2027/28");
    expect(nextAcademicYear("2099/00")).toBe("2100/01");
    expect(() => nextAcademicYear("2026")).toThrow(RangeError);
  });
});
