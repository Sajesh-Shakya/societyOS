import { describe, expect, it } from "vitest";
import { emptyFacts, type PlanContent } from "./event";
import { cloneForNextYear } from "./handover";
import { dueReminders, evaluatePlan, reminderStage } from "./plan-eval";

const facts = {
  ...emptyFacts("imperial", "icu"),
  title: "Spring ball",
  eventDate: "2027-03-13",
  headcount: 120,
  estimatedSpendGbp: 4000,
  hasExternalSpeaker: true,
};
const plan: PlanContent = { facts, riskItems: [], budgetItems: [], faqItems: [] };

describe("cloneForNextYear", () => {
  it("moves the date 52 weeks, keeps owners and notes, and resets progress", () => {
    const checklist = { a: { requirementId: "a", ownerRole: "treasurer" as const, status: "approved" as const, notes: "Venue is slow to reply" } };
    const next = cloneForNextYear(plan, checklist);
    expect(next.content.facts.eventDate).toBe("2028-03-11");
    expect(new Date("2028-03-11").getUTCDay()).toBe(new Date("2027-03-13").getUTCDay());
    expect(next.checklist.a).toEqual({ ...checklist.a, status: "todo" });
    expect(cloneForNextYear({ ...plan, facts: { ...facts, eventDate: null } }, {}).content.facts.eventDate).toBeNull();
  });
});

describe("reminders", () => {
  it("maps a due date to the tightest stage reached", () => {
    expect(reminderStage("2027-01-20", "2027-01-12")).toBeNull();
    expect(reminderStage("2027-01-20", "2027-01-13")).toBe("7d");
    expect(reminderStage("2027-01-20", "2027-01-17")).toBe("3d");
    expect(reminderStage("2027-01-20", "2027-01-19")).toBe("1d");
    expect(reminderStage("2027-01-20", "2027-01-20")).toBe("1d");
    expect(reminderStage("2027-01-20", "2027-01-21")).toBe("overdue");
  });

  it("reminds only for outstanding requirements of events still to come", () => {
    const evaluation = evaluatePlan(plan, {}, "2027-01-01");
    const first = evaluation?.requirements.find((r) => r.dueDate);
    expect(first?.dueDate).toBeTruthy();
    const today = first!.dueDate!;
    const due = dueReminders(plan, {}, today);
    expect(due.map((d) => d.requirement.id)).toContain(first!.id);
    const done = { [first!.id]: { requirementId: first!.id, ownerRole: "chair" as const, status: "submitted" as const, notes: "" } };
    expect(dueReminders(plan, done, today).map((d) => d.requirement.id)).not.toContain(first!.id);
    expect(dueReminders(plan, {}, "2027-03-14")).toEqual([]);
  });

describe("handover across the August boundary", () => {
  it("moves an early-August event into the next academic year", () => {
    const facts = { ...emptyFacts("imperial", "icu"), title: "Welcome picnic", eventDate: "2026-08-01" };
    const next = cloneForNextYear({ facts, riskItems: [], budgetItems: [], faqItems: [] }, {});
    expect(next.content.facts.eventDate).toBe("2027-08-07");
  });
});
});
