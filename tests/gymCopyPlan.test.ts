import { describe, expect, it } from "vitest";
import { planCopy, verifyCopy } from "../scripts/gymCopyPlan.mjs";
import { isEditableStatus } from "@/lib/programTracker/types";

const NOW = "2026-12-17T00:00:00.000Z";

const liveMember = {
  id: "m1",
  name: " Jane Citizen ",
  coach: "Dean",
  type: "Rehab",
  status: "Active",
  block_start: "2026-06-15",
  block_weeks: 4,
  next_due: "2026-07-13",
  due_status: "Upcoming",
  notes: null,
  hold_start: "",
  hold_weeks: null,
  created_at: "2026-07-31T07:00:00Z",
  updated_at: "2026-08-01T07:00:00Z",
};

const blockDone = { id: "a1", member_id: "m1", name: "Jane Citizen", coach: "Dean", type: "Rehab", status: "Active", block_start: "2026-05-18", block_weeks: 4, next_due: "2026-06-15", notes: null, archived_at: "2026-06-15T01:00:00Z", archive_type: "block_complete" };
const cancelledOld = { id: "a2", member_id: "gone", name: "Old Member", coach: "Sam", type: "Online", status: "Cancelled", block_start: "2026-03-02", block_weeks: 4, next_due: "2026-03-30", notes: "moved away", archived_at: "2026-04-01T01:00:00Z", archive_type: "cancelled" };
const cancelledLater = { ...cancelledOld, id: "a3", notes: "moved away for good", archived_at: "2026-05-01T01:00:00Z" };
const meeting = { id: "mt1", meeting_date: "2026-12-16", notes: { "0": "Weekly overview" }, created_at: "2026-12-10T00:00:00Z" };

describe("planCopy", () => {
  it("keeps ids, trims names and turns blank dates into null", () => {
    const plan = planCopy({ members: [liveMember], archive: [], meetings: [] }, NOW);
    expect(plan.problems).toEqual([]);
    expect(plan.members).toEqual([
      expect.objectContaining({ id: "m1", name: "Jane Citizen", hold_start: null, cancelled_at: null, created_at: liveMember.created_at, updated_at: liveMember.updated_at }),
    ]);
  });

  it("recreates each deleted cancelled member once, from their latest cancellation", () => {
    const plan = planCopy({ members: [liveMember], archive: [blockDone, cancelledOld, cancelledLater], meetings: [] }, NOW);
    const recreated = plan.members.filter((m) => m.status === "Cancelled");
    expect(recreated).toHaveLength(1);
    expect(recreated[0]).toMatchObject({ id: "gone", name: "Old Member", notes: "moved away for good", cancelled_at: cancelledLater.archived_at });
    expect(plan.stats).toMatchObject({ liveMembers: 1, cancelledMembersRecreated: 1, archiveRows: 3 });
  });

  it("doesn't recreate a cancelled snapshot whose member is still live", () => {
    const plan = planCopy({ members: [liveMember], archive: [{ ...cancelledOld, member_id: "m1" }], meetings: [] }, NOW);
    expect(plan.members).toHaveLength(1);
  });

  it("gives every row every timestamp column, so a bulk upsert never writes null into one", () => {
    const plan = planCopy({ members: [{ ...liveMember, created_at: undefined, updated_at: undefined }], archive: [{ ...blockDone, archived_at: undefined }], meetings: [{ ...meeting, created_at: undefined }] }, NOW);
    expect(plan.members[0]).toMatchObject({ created_at: NOW, updated_at: NOW });
    expect(plan.archive[0].archived_at).toBe(NOW);
    expect(plan.meetings[0].created_at).toBe(NOW);
  });

  it("defaults a missing block length to 4 weeks", () => {
    const plan = planCopy({ members: [{ ...liveMember, block_weeks: null }], archive: [], meetings: [] }, NOW);
    expect(plan.members[0].block_weeks).toBe(4);
  });

  it("lists coach names outside the standard five", () => {
    const plan = planCopy({ members: [{ ...liveMember, coach: "Tayla" }], archive: [], meetings: [] }, NOW);
    expect(plan.coachesToAdd).toEqual(["Tayla"]);
  });

  it("reports rows that would not fit the new tables instead of copying them silently", () => {
    const plan = planCopy(
      {
        members: [{ ...liveMember, status: "Paused" }, { ...liveMember, id: "m2", name: "  ", block_start: "15/06/2026" }],
        archive: [{ ...blockDone, archive_type: "something" }],
        meetings: [{ ...meeting, meeting_date: null }],
      },
      NOW
    );
    expect(plan.problems).toEqual(
      expect.arrayContaining([
        'member m1: unknown status "Paused"',
        "member m2: has no name",
        'member m2 block_start: "15/06/2026" is not a date',
        'archive a1: unknown archive_type "something"',
        "meeting mt1: has no meeting date",
      ])
    );
  });
});

describe("verifyCopy", () => {
  const plan = planCopy({ members: [liveMember], archive: [blockDone, cancelledOld], meetings: [meeting] }, NOW);

  it("passes when every row arrived", () => {
    expect(verifyCopy(plan, { memberIds: ["m1", "gone"], currentMemberCount: 1, archiveIds: ["a1", "a2"], meetingIds: ["mt1"] })).toEqual([]);
  });

  it("names missing rows, extra rows and a current-member count mismatch", () => {
    const mismatches = verifyCopy(plan, { memberIds: ["m1", "new"], currentMemberCount: 2, archiveIds: ["a1", "a2"], meetingIds: [] });
    expect(mismatches).toEqual([
      "members: 1 missing (e.g. gone)",
      "members: 1 in the new database that aren't in the old one (e.g. new)",
      "meetings: 1 missing (e.g. mt1)",
      "current (not cancelled) members: old database has 1, new database has 2",
    ]);
  });
});

describe("isEditableStatus", () => {
  it("only allows the statuses the edit form offers", () => {
    expect(isEditableStatus("Active")).toBe(true);
    expect(isEditableStatus("Hold")).toBe(true);
    expect(isEditableStatus("Cancelled")).toBe(false);
    expect(isEditableStatus(undefined)).toBe(false);
  });
});
