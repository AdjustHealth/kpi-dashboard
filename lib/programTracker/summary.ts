/**
 * Pure counting and grouping helpers shared by the Gym Dashboard, My List and
 * Members pages (server and client), and by the weekly paid-member snapshot.
 * Every member passed in is expected to carry a live due_status already (see
 * withLiveDueStatus) — nothing here trusts the stored column.
 */
import { todayInClinicTz } from "@/lib/week";
import { calcDueStatus, effectiveStatus, holdEndOf } from "./date";
import { Member, PROGRAM_TRACKER_PAID_TYPES, PROGRAM_TRACKER_TYPES, normType } from "./types";

type Countable = Pick<Member, "status" | "type" | "hold_start">;

export interface GymCounts {
  /** Active members on a paying membership — the "Total paid" number. */
  paid: number;
  active: number;
  onHold: number;
  /** Active members per type, keyed by the display name in PROGRAM_TRACKER_TYPES (plus "Other" for anything unrecognised). */
  activeByType: Record<string, number>;
}

export function isPaidType(type: string | null | undefined): boolean {
  return PROGRAM_TRACKER_PAID_TYPES.includes(normType(type));
}

/** The type's canonical display name, so "move strong" and "Move Strong" count together. */
export function displayType(type: string | null | undefined): string {
  const n = normType(type);
  return PROGRAM_TRACKER_TYPES.find((t) => normType(t) === n) ?? "Other";
}

export function gymCounts(members: Countable[]): GymCounts {
  const activeByType: Record<string, number> = {};
  let paid = 0;
  let active = 0;
  let onHold = 0;
  for (const m of members) {
    const s = effectiveStatus(m);
    if (s === "Hold") onHold++;
    if (s !== "Active") continue;
    active++;
    if (isPaidType(m.type)) paid++;
    const t = displayType(m.type);
    activeByType[t] = (activeByType[t] ?? 0) + 1;
  }
  return { paid, active, onHold, activeByType };
}

export function isOverdue(m: Pick<Member, "due_status">): boolean {
  return m.due_status === "OVERDUE" || m.due_status === "Hold overdue";
}

export function isDueSoon(m: Pick<Member, "due_status">): boolean {
  return m.due_status === "Due this week";
}

export function isHoldEnding(m: Pick<Member, "due_status">): boolean {
  return m.due_status === "Hold ending soon";
}

/** The three "needs doing" groups My List and the Dashboard show, plus everyone else. Overdue holds count as overdue. */
export function attentionGroups<T extends Member>(members: T[]) {
  const byDue = (a: T, b: T) => (a.next_due ?? "9999").localeCompare(b.next_due ?? "9999") || a.name.localeCompare(b.name);
  const overdue = members.filter(isOverdue).sort(byDue);
  const dueSoon = members.filter(isDueSoon).sort(byDue);
  const holdsEnding = members.filter(isHoldEnding).sort((a, b) => a.name.localeCompare(b.name));
  const rest = members.filter((m) => !isOverdue(m) && !isDueSoon(m) && !isHoldEnding(m)).sort(byDue);
  return { overdue, dueSoon, holdsEnding, rest };
}

/**
 * Which week of the current block a member is in (1-based, capped at the
 * block length), for the little week bars. Null when there's no block start
 * or the block hasn't started yet.
 */
export function blockProgress(m: Pick<Member, "block_start" | "block_weeks">, today: Date = todayInClinicTz()): { week: number; of: number } | null {
  if (!m.block_start) return null;
  const of = m.block_weeks || 4;
  const start = new Date(m.block_start + "T00:00:00");
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  const days = Math.round((t.getTime() - start.getTime()) / 86_400_000);
  if (days < 0) return null;
  return { week: Math.min(of, Math.floor(days / 7) + 1), of };
}

function shortDay(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
}

/** The one-line "when" for a member in an action list: "Overdue 3 days", "Due Mon 21 Dec", "Back Mon 21 Dec", "Next due Mon 18 Jan". */
export function whenLabel(m: Member, today: Date = todayInClinicTz()): string {
  const holdEnd = holdEndOf(m);
  const isHold = effectiveStatus(m) === "Hold";
  const date = isHold ? holdEnd : m.next_due;
  if (!date) return isHold ? "On hold" : "No due date";
  if (isOverdue(m)) {
    const t = new Date(today);
    t.setHours(0, 0, 0, 0);
    const days = Math.round((t.getTime() - new Date(date + "T00:00:00").getTime()) / 86_400_000);
    return `${isHold ? "Hold ended" : "Overdue"} ${days} ${days === 1 ? "day" : "days"}${isHold ? " ago" : ""}`;
  }
  if (isHoldEnding(m)) return `Back ${shortDay(date)}`;
  if (isDueSoon(m)) return `Due ${shortDay(date)}`;
  return isHold ? `Back ${shortDay(date)}` : `Next due ${shortDay(date)}`;
}

/** due_status depends on today's date, so it's always recomputed on read, never trusted from the stored column. */
export function withLiveDueStatus<T extends Member>(members: T[]): T[] {
  return members.map((m) => ({ ...m, due_status: calcDueStatus(m.next_due, effectiveStatus(m), holdEndOf(m)) }));
}
