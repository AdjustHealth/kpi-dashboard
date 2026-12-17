// Pure planning logic for scripts/copy-gym-data.mjs — no I/O, so it's unit
// tested (tests/gymCopyPlan.test.ts). Turns the old Program Tracker's rows
// into rows for the new gym_* tables (migration 0081_adjust_gym_tables.sql),
// keeping every id, and lists anything that would stop a clean copy.

export const KNOWN_COACHES = ["Dean", "Sam", "Wilson", "Michael", "Lachlan"];
const VALID_STATUSES = ["Active", "Hold"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}/;

/** "" / null / undefined -> null; "2026-06-15" or "2026-06-15T00:00:00Z" -> "2026-06-15". Anything else is a problem. */
export function toDate(value, problems, where) {
  if (value === null || value === undefined || value === "") return null;
  const s = String(value);
  if (!DATE_RE.test(s)) {
    problems.push(`${where}: "${s}" is not a date`);
    return null;
  }
  return s.slice(0, 10);
}

function toInt(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function blankToNull(value) {
  if (value === null || value === undefined) return null;
  const s = String(value);
  return s.trim() === "" ? null : s;
}

function mapMember(src, problems, now) {
  const where = `member ${src.id}`;
  if (!src.id) problems.push(`a member has no id (name: ${src.name ?? "?"})`);
  if (!blankToNull(src.name)) problems.push(`${where}: has no name`);
  const status = blankToNull(src.status);
  if (status !== null && !VALID_STATUSES.includes(status)) problems.push(`${where}: unknown status "${status}"`);
  return {
    id: src.id,
    name: String(src.name ?? "").trim(),
    coach: blankToNull(src.coach),
    type: blankToNull(src.type),
    status,
    block_start: toDate(src.block_start, problems, `${where} block_start`),
    block_weeks: toInt(src.block_weeks) ?? 4,
    next_due: toDate(src.next_due, problems, `${where} next_due`),
    due_status: blankToNull(src.due_status),
    notes: src.notes ?? null,
    hold_start: toDate(src.hold_start, problems, `${where} hold_start`),
    hold_weeks: toInt(src.hold_weeks),
    cancelled_at: null,
    created_at: src.created_at ?? now,
    updated_at: src.updated_at ?? src.created_at ?? now,
  };
}

function mapArchive(src, problems, now) {
  const where = `archive ${src.id}`;
  if (!src.id) problems.push(`an archive row has no id (name: ${src.name ?? "?"})`);
  if (!["block_complete", "cancelled"].includes(src.archive_type)) problems.push(`${where}: unknown archive_type "${src.archive_type}"`);
  return {
    id: src.id,
    member_id: src.member_id ?? null,
    name: String(src.name ?? "").trim(),
    coach: blankToNull(src.coach),
    type: blankToNull(src.type),
    status: blankToNull(src.status),
    block_start: toDate(src.block_start, problems, `${where} block_start`),
    block_weeks: toInt(src.block_weeks),
    next_due: toDate(src.next_due, problems, `${where} next_due`),
    notes: src.notes ?? null,
    archive_type: src.archive_type,
    archived_at: src.archived_at ?? now,
  };
}

function mapMeeting(src, problems, now) {
  const where = `meeting ${src.id}`;
  if (!src.id) problems.push("a meeting has no id");
  const date = toDate(src.meeting_date, problems, `${where} meeting_date`);
  if (!date) problems.push(`${where}: has no meeting date`);
  const notes = src.notes && typeof src.notes === "object" && !Array.isArray(src.notes) ? src.notes : {};
  return { id: src.id, meeting_date: date, notes, created_at: src.created_at ?? now };
}

/**
 * The old tracker deleted cancelled members, keeping only a "cancelled"
 * archive snapshot. Recreate each as a cancelled gym_members row with the
 * same id, so their archived blocks stay linked to a real member record.
 * If one member id was cancelled more than once, the latest snapshot wins.
 */
function cancelledMembersFromArchive(archiveRows, liveIds) {
  const latest = new Map();
  let skippedNoMemberId = 0;
  for (const a of archiveRows) {
    if (a.archive_type !== "cancelled") continue;
    if (!a.member_id) {
      skippedNoMemberId++;
      continue;
    }
    if (liveIds.has(a.member_id)) continue;
    const prev = latest.get(a.member_id);
    if (!prev || String(a.archived_at ?? "") > String(prev.archived_at ?? "")) latest.set(a.member_id, a);
  }
  const members = [...latest.values()].map((a) => ({
    id: a.member_id,
    name: a.name || "(unknown)",
    coach: a.coach,
    type: a.type,
    status: "Cancelled",
    block_start: a.block_start,
    block_weeks: a.block_weeks ?? 4,
    next_due: a.next_due,
    due_status: null,
    notes: a.notes,
    hold_start: null,
    hold_weeks: null,
    cancelled_at: a.archived_at,
    created_at: a.archived_at,
    updated_at: a.archived_at,
  }));
  return { members, skippedNoMemberId };
}

/** Builds everything the copy will write, plus the problems that must be fixed first. */
// Every row carries every column: a bulk upsert writes a missing column as null.
export function planCopy({ members, archive, meetings }, now = new Date().toISOString()) {
  const problems = [];
  const liveMembers = members.map((m) => mapMember(m, problems, now));
  const archiveRows = archive.map((a) => mapArchive(a, problems, now));
  const meetingRows = meetings.map((m) => mapMeeting(m, problems, now));

  const liveIds = new Set(liveMembers.map((m) => m.id));
  if (liveIds.size !== liveMembers.length) problems.push("two live members share the same id");
  const { members: cancelledMembers, skippedNoMemberId } = cancelledMembersFromArchive(archiveRows, liveIds);

  const allMembers = [...liveMembers, ...cancelledMembers];
  const coachesToAdd = [...new Set(allMembers.map((m) => m.coach).filter((c) => c && !KNOWN_COACHES.includes(c)))].sort();

  return {
    members: allMembers,
    archive: archiveRows,
    meetings: meetingRows,
    coachesToAdd,
    problems,
    stats: {
      liveMembers: liveMembers.length,
      cancelledMembersRecreated: cancelledMembers.length,
      cancelledSnapshotsWithoutMemberId: skippedNoMemberId,
      archiveRows: archiveRows.length,
      meetings: meetingRows.length,
    },
  };
}

/** Compares what's now in the target with the plan. Returns a list of mismatches — empty means the copy is complete. */
export function verifyCopy(plan, target) {
  const mismatches = [];
  const check = (label, expectedIds, actualIds) => {
    const actual = new Set(actualIds);
    const missing = expectedIds.filter((id) => !actual.has(id));
    if (missing.length) mismatches.push(`${label}: ${missing.length} missing (e.g. ${missing.slice(0, 3).join(", ")})`);
    const expected = new Set(expectedIds);
    const extra = actualIds.filter((id) => !expected.has(id));
    if (extra.length) mismatches.push(`${label}: ${extra.length} in the new database that aren't in the old one (e.g. ${extra.slice(0, 3).join(", ")})`);
  };
  check("members", plan.members.map((m) => m.id), target.memberIds);
  check("archive", plan.archive.map((a) => a.id), target.archiveIds);
  check("meetings", plan.meetings.map((m) => m.id), target.meetingIds);
  if (target.currentMemberCount !== plan.stats.liveMembers) {
    mismatches.push(`current (not cancelled) members: old database has ${plan.stats.liveMembers}, new database has ${target.currentMemberCount}`);
  }
  return mismatches;
}
