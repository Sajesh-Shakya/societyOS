import { describe, expect, it } from "vitest";
import { getProcess, PROCESSES } from "../processes/registry";
import { submitByFor } from "../processes/request";
import { imperialRulebook } from "../rules/rulebooks/imperial";
import {
  currentUpdates,
  cutoffFor,
  lastDayOf,
  rulesAwaitingCheck,
  standingUpdates,
  UNION_UPDATES,
  UnionUpdateSchema,
  updateClosures,
  updateCutoffs,
  type UnionUpdate,
} from "./index";

const base: UnionUpdate = {
  id: "imperial.2026-11-27.spring-rooms",
  universityId: "imperial",
  processId: "imperial.room-booking",
  kind: "deadline",
  title: "Spring term weekly room bookings",
  appliesFrom: "2027-01-11",
  appliesTo: "2027-03-26",
  dueBy: "2026-12-07",
  quote: "Spring term repeat weekly room booking requests close on 7 December.",
  sourceTitle: "Committee Newsletter",
  sourceUrl: "https://mailchi.mp/abc/room-bookings",
  publishedOn: "2026-11-27",
  status: "approved",
};
const make = (over: Partial<UnionUpdate>): UnionUpdate => ({ ...base, ...over });

describe("the recorded updates", () => {
  it("each name a real process, or none", () => {
    for (const u of UNION_UPDATES) if (u.processId) expect(getProcess(u.processId), u.id).toBeDefined();
  });

  it("have unique ids and only supersede an update that exists", () => {
    const ids = UNION_UPDATES.map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const u of UNION_UPDATES) if (u.supersedes) expect(ids, u.id).toContain(u.supersedes);
  });
});

describe("update schema", () => {
  it("accepts a quoted, dated update from the newsletter archive", () => {
    expect(UnionUpdateSchema.safeParse(base).success).toBe(true);
  });

  it.each([
    ["a link outside the union's sites", { sourceUrl: "https://example.com/news" }],
    ["a link that is not https", { sourceUrl: "http://mailchi.mp/abc/room-bookings" }],
    ["an id that does not carry the published date", { id: "imperial.2026-11-28.spring-rooms" }],
    ["a process from another union", { processId: "exeter.room-booking" }],
    ["a window that ends before it starts", { appliesTo: "2027-01-01" }],
    ["a date that does not exist", { dueBy: "2026-02-30" }],
    ["an unknown field", { summary: "Made up" } as Partial<UnionUpdate>],
  ])("rejects %s", (_name, over) => {
    expect(UnionUpdateSchema.safeParse(make(over)).success).toBe(false);
  });
});

describe("which updates apply", () => {
  it("never reads a proposed update", () => {
    expect(standingUpdates("imperial", [make({ status: "proposed" })])).toEqual([]);
    expect(updateCutoffs("imperial.room-booking", [make({ status: "proposed" })])).toEqual([]);
  });

  it("drops an update the day after its last date and keeps it on that day", () => {
    expect(currentUpdates("imperial", "2027-03-26", undefined, [base])).toHaveLength(1);
    expect(currentUpdates("imperial", "2027-03-27", undefined, [base])).toEqual([]);
  });

  it("shows an update with no dates for four weeks", () => {
    const undated = make({ kind: "info", appliesFrom: null, appliesTo: null, dueBy: null });
    expect(lastDayOf(undated)).toBe("2026-12-25");
    expect(currentUpdates("imperial", "2026-12-26", undefined, [undated])).toEqual([]);
  });

  it("replaces an update with the newer one that supersedes it, and keeps both on file", () => {
    const newer = make({ id: "imperial.2026-12-04.spring-rooms", publishedOn: "2026-12-04", dueBy: "2026-12-11", supersedes: base.id });
    const all = [base, newer];
    expect(standingUpdates("imperial", all).map((u) => u.id)).toEqual([newer.id]);
    expect(updateCutoffs("imperial.room-booking", all).map((c) => c.dueBy)).toEqual(["2026-12-11"]);
    // A proposed replacement changes nothing until it is approved.
    expect(standingUpdates("imperial", [base, { ...newer, status: "proposed" }]).map((u) => u.id)).toEqual([base.id]);
  });

  it("filters by process and lists the newest first", () => {
    const other = make({ id: "imperial.2026-12-18.closure", processId: null, kind: "closure", publishedOn: "2026-12-18", dueBy: null });
    expect(currentUpdates("imperial", "2027-01-01", undefined, [base, other]).map((u) => u.id)).toEqual([other.id, base.id]);
    expect(currentUpdates("imperial", "2027-01-01", "imperial.room-booking", [base, other]).map((u) => u.id)).toEqual([base.id]);
    expect(currentUpdates("exeter", "2027-01-01", undefined, [base, other])).toEqual([]);
  });
});

describe("announced cut-offs", () => {
  it("only come from a deadline with a window and a due date", () => {
    expect(updateCutoffs("imperial.room-booking", [base])).toEqual([{ from: "2027-01-11", to: "2027-03-26", dueBy: "2026-12-07", label: base.title }]);
    expect(updateCutoffs("imperial.room-booking", [make({ kind: "reminder" })])).toEqual([]);
    expect(updateCutoffs("imperial.room-booking", [make({ appliesTo: null, appliesFrom: null })])).toEqual([]);
    expect(updateCutoffs("imperial.minibus", [base])).toEqual([]);
  });

  it("pick the earliest cut-off whose window holds the date", () => {
    const cutoffs = [
      { from: "2027-01-01", to: "2027-01-31", dueBy: "2026-12-10" },
      { from: "2027-01-10", to: "2027-01-20", dueBy: "2026-12-01" },
    ];
    expect(cutoffFor(cutoffs, "2027-01-15")?.dueBy).toBe("2026-12-01");
    expect(cutoffFor(cutoffs, "2027-01-25")?.dueBy).toBe("2026-12-10");
    expect(cutoffFor(cutoffs, "2027-02-01")).toBeUndefined();
    expect(cutoffFor(undefined, "2027-02-01")).toBeUndefined();
  });

  it("move a request's submit-by date earlier, never later", () => {
    const room = PROCESSES.find((p) => p.id === "imperial.room-booking")!;
    const usual = submitByFor(room, "2027-01-18");
    const withCutoff = { ...room, cutoffs: updateCutoffs(room.id, [base]) };
    expect(submitByFor(withCutoff, "2027-01-18")).toBe("2026-12-07");
    expect(submitByFor(withCutoff, "2027-04-20")).toBe(submitByFor(room, "2027-04-20"));
    const late = { ...room, cutoffs: [{ from: "2027-01-11", to: "2027-03-26", dueBy: "2027-01-17", label: "after the lead time" }] };
    expect(submitByFor(late, "2027-01-18")).toBe(usual);
  });
});

describe("the year the rules were checked for", () => {
  it("is silent inside that year and speaks up from 1 August", () => {
    expect(rulesAwaitingCheck("imperial", "2027-07-31")).toBeNull();
    expect(rulesAwaitingCheck("imperial", "2027-08-01")).toEqual({ checkedFor: "2026/27", current: "2027/28" });
    expect(rulesAwaitingCheck("exeter", "2027-08-01")).toBeNull();
  });
});

describe("announced closures", () => {
  const closed = make({ id: "imperial.2026-12-18.closed", processId: null, kind: "closure", appliesFrom: "2026-12-18", appliesTo: "2027-01-03", dueBy: null });

  it("come only from approved, union-wide closures with both dates", () => {
    expect(updateClosures("imperial", [closed])).toEqual([{ from: "2026-12-18", to: "2027-01-03", label: closed.title }]);
    for (const over of [{ status: "proposed" as const }, { processId: "imperial.room-booking" }, { kind: "delay" as const }, { appliesTo: null }]) {
      expect(updateClosures("imperial", [make({ ...closed, ...over })])).toEqual([]);
    }
    expect(updateClosures("exeter", [closed])).toEqual([]);
  });

  it("are left out of working-day counts: staff away from 18 December are not counted", () => {
    const room = getProcess("imperial.room-booking")!;
    expect(submitByFor(room, "2027-01-08", "", imperialRulebook.calendar)).toBe("2026-12-17");
  });
});
