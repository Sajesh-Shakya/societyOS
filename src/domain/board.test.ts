import { describe, expect, it } from "vitest";
import {
  filterCards,
  isCardOverdue,
  moveCardInList,
  parseLabelsInput,
  type BoardCard,
} from "./board";

const card = (overrides: Partial<BoardCard>): BoardCard => ({
  id: "00000000-0000-4000-8000-000000000001",
  societyId: "s1",
  columnId: "c1",
  title: "Book room",
  description: "",
  position: 0,
  priority: "medium",
  labels: [],
  assigneeId: null,
  dueDate: null,
  eventId: null,
  createdAt: "2027-01-01T00:00:00Z",
  updatedAt: "2027-01-01T00:00:00Z",
  ...overrides,
});

describe("board domain", () => {
  it("parses comma-separated labels, deduplicates case-insensitively, and caps at 8", () => {
    expect(parseLabelsInput("Event, finance, EVENT, , Union")).toEqual(["Event", "finance", "Union"]);
    expect(parseLabelsInput("a,b,c,d,e,f,g,h,i,j")).toHaveLength(8);
  });

  it("moves a card across columns and renumbers both columns contiguously", () => {
    const cards = [
      card({ id: "1", columnId: "c1", position: 0 }),
      card({ id: "2", columnId: "c1", position: 1 }),
      card({ id: "3", columnId: "c2", position: 0 }),
    ];
    const next = moveCardInList(cards, "1", "c2", 0);
    const c1 = next.filter((c) => c.columnId === "c1").sort((a, b) => a.position - b.position);
    const c2 = next.filter((c) => c.columnId === "c2").sort((a, b) => a.position - b.position);
    expect(c1.map((c) => [c.id, c.position])).toEqual([["2", 0]]);
    expect(c2.map((c) => [c.id, c.position])).toEqual([["1", 0], ["3", 1]]);
  });

  it("moves a card within the same column", () => {
    const cards = [
      card({ id: "1", columnId: "c1", position: 0 }),
      card({ id: "2", columnId: "c1", position: 1 }),
      card({ id: "3", columnId: "c1", position: 2 }),
    ];
    const next = moveCardInList(cards, "1", "c1", 2);
    const c1 = next.filter((c) => c.columnId === "c1").sort((a, b) => a.position - b.position);
    expect(c1.map((c) => [c.id, c.position])).toEqual([["2", 0], ["3", 1], ["1", 2]]);
  });

  it("filters by query, assignee, and priority", () => {
    const cards = [
      card({ id: "1", title: "Book coach", priority: "high", assigneeId: "u1", labels: ["Event"] }),
      card({ id: "2", title: "Pay invoice", priority: "low", assigneeId: null, labels: ["Finance"] }),
    ];
    expect(filterCards(cards, { query: "finance", assigneeId: "", priority: "" }).map((c) => c.id)).toEqual(["2"]);
    expect(filterCards(cards, { query: "", assigneeId: "unassigned", priority: "" }).map((c) => c.id)).toEqual(["2"]);
    expect(filterCards(cards, { query: "", assigneeId: "u1", priority: "high" }).map((c) => c.id)).toEqual(["1"]);
  });

  it("flags overdue due dates strictly before today", () => {
    expect(isCardOverdue("2027-01-01", "2027-01-02")).toBe(true);
    expect(isCardOverdue("2027-01-02", "2027-01-02")).toBe(false);
    expect(isCardOverdue(null, "2027-01-02")).toBe(false);
  });
});
