import { describe, expect, it } from "vitest";
import { attentionGroups, blockProgress, displayType, gymCounts, isPaidType } from "@/lib/programTracker/summary";
import { currentWeekEnding } from "@/lib/programTracker/snapshotWeek";
import type { Member } from "@/lib/programTracker/types";

function member(p: Partial<Member>): Member {
  return {
    id: p.id ?? Math.random().toString(36),
    name: p.name ?? "Test",
    coach: "Sam",
    type: "Rehab",
    status: "Active",
    block_start: null,
    block_weeks: 4,
    next_due: null,
    due_status: "Upcoming",
    notes: null,
    hold_start: null,
    hold_weeks: null,
    created_at: "",
    updated_at: "",
    ...p,
  };
}

describe("gymCounts", () => {
  it("counts paid as active members on a paying type only", () => {
    const c = gymCounts([
      member({ type: "Rehab" }),
      member({ type: "move strong" }),
      member({ type: "Online" }),
      member({ type: "Youth Sponsored" }),
      member({ type: "Rehab", status: "Hold", hold_start: "2000-01-01", hold_weeks: 2 }),
    ]);
    expect(c.paid).toBe(2);
    expect(c.active).toBe(4);
    expect(c.onHold).toBe(1);
    expect(c.activeByType).toEqual({ Rehab: 1, "Move Strong": 1, Online: 1, "Youth Sponsored": 1 });
  });

  it("treats a hold that hasn't started yet as active", () => {
    const c = gymCounts([member({ status: "Hold", hold_start: "2999-01-01", hold_weeks: 2 })]);
    expect(c.active).toBe(1);
    expect(c.onHold).toBe(0);
  });
});

describe("types", () => {
  it("normalises type names", () => {
    expect(displayType("third-party")).toBe("Third Party");
    expect(displayType("Mystery")).toBe("Other");
    expect(isPaidType("Youth")).toBe(true);
    expect(isPaidType("Youth Sponsored")).toBe(false);
  });
});

describe("attentionGroups", () => {
  it("splits members into overdue, due soon, holds ending and the rest", () => {
    const g = attentionGroups([
      member({ id: "a", due_status: "OVERDUE" }),
      member({ id: "b", due_status: "Hold overdue" }),
      member({ id: "c", due_status: "Due this week" }),
      member({ id: "d", due_status: "Hold ending soon" }),
      member({ id: "e", due_status: "Upcoming" }),
    ]);
    expect(g.overdue.map((m) => m.id).sort()).toEqual(["a", "b"]);
    expect(g.dueSoon.map((m) => m.id)).toEqual(["c"]);
    expect(g.holdsEnding.map((m) => m.id)).toEqual(["d"]);
    expect(g.rest.map((m) => m.id)).toEqual(["e"]);
  });
});

describe("blockProgress", () => {
  const today = new Date(2026, 11, 16); // Wed 16 Dec 2026
  it("gives the week of the block, capped at its length", () => {
    expect(blockProgress({ block_start: "2026-12-14", block_weeks: 4 }, today)).toEqual({ week: 1, of: 4 });
    expect(blockProgress({ block_start: "2026-12-07", block_weeks: 4 }, today)).toEqual({ week: 2, of: 4 });
    expect(blockProgress({ block_start: "2026-10-01", block_weeks: 4 }, today)).toEqual({ week: 4, of: 4 });
  });
  it("is null before the block starts or without a start", () => {
    expect(blockProgress({ block_start: "2026-12-21", block_weeks: 4 }, today)).toBeNull();
    expect(blockProgress({ block_start: null, block_weeks: 4 }, today)).toBeNull();
  });
});

describe("currentWeekEnding", () => {
  it("is the coming Saturday, or today on a Saturday", () => {
    expect(currentWeekEnding(new Date(2026, 11, 16))).toBe("2026-12-19");
    expect(currentWeekEnding(new Date(2026, 11, 19))).toBe("2026-12-19");
    expect(currentWeekEnding(new Date(2026, 11, 20))).toBe("2026-12-26");
  });
});
