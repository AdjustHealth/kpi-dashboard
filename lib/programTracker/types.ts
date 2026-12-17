export const PROGRAM_TRACKER_COACHES = ["Dean", "Sam", "Wilson", "Michael", "Lachlan"] as const;
// "Youth Sponsored" is distinct from both "Youth" (a real paying youth
// member, see PROGRAM_TRACKER_PAID_TYPES below) and "Sponsored" (an adult
// free member) -- a youth member who trains for free (e.g. a family member)
// still needs their own category for visibility/reporting, but must NOT
// count as a paying member the way plain "Youth" does.
export const PROGRAM_TRACKER_TYPES = ["Rehab", "Performance", "Online", "Third Party", "Sponsored", "Youth", "Youth Sponsored", "Move Strong"] as const;
/** Statuses a member can be saved with from the edit form. "Cancelled" exists in the database too, but is only ever set by the cancel action. */
export const PROGRAM_TRACKER_STATUSES = ["Active", "Hold"] as const;

export function isEditableStatus(s: unknown): s is (typeof PROGRAM_TRACKER_STATUSES)[number] {
  return typeof s === "string" && (PROGRAM_TRACKER_STATUSES as readonly string[]).includes(s);
}

/** Membership types that count toward "Total paid" on the dashboard — matches the standalone site's own paidTypes list (normalised: lowercase, spaces/hyphens stripped). "Youth Sponsored" is deliberately excluded, same as "Sponsored" -- it's a free membership. */
export const PROGRAM_TRACKER_PAID_TYPES = ["rehab", "performance", "thirdparty", "movestrong", "youth"];

/** Same normalisation as the standalone site's norm() — "Move Strong" -> "movestrong" — for comparing a stored type against PROGRAM_TRACKER_PAID_TYPES or another type name. */
export function normType(t: string | null | undefined): string {
  return (t ?? "").toLowerCase().replace(/[\s-]/g, "");
}

export interface Member {
  id: string;
  name: string;
  coach: string | null;
  type: string | null;
  status: string | null;
  block_start: string | null;
  block_weeks: number | null;
  next_due: string | null;
  due_status: string | null;
  notes: string | null;
  hold_start: string | null;
  hold_weeks: number | null;
  /** Optional contact details, used to match members to LUMIN / Nookal records. */
  email?: string | null;
  phone?: string | null;
  date_of_birth?: string | null;
  /** Set when the member is removed from the tracker; such members are never listed. */
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ArchiveRow {
  id: string;
  member_id: string;
  name: string;
  coach: string | null;
  type: string | null;
  status: string | null;
  block_start: string | null;
  block_weeks: number | null;
  next_due: string | null;
  notes: string | null;
  archived_at: string;
  archive_type: "block_complete" | "cancelled";
}

export interface Meeting {
  id: string;
  meeting_date: string;
  notes: Record<string, string>;
  created_at: string;
}

/** Ported verbatim from the standalone Program Tracker — each entry's index is the key under meetings.notes. */
export const AGENDA_DEFS: { title: string; sub: string }[] = [
  { title: "Weekly overview", sub: "New agenda items / Issues? / Questions / Training needed?" },
  { title: "New members - handover", sub: "Move from Glofox to Tracker" },
  { title: "Membership cancellations", sub: "Cancel from Tracker / Reasoning followed up? / Missed payments?" },
  { title: "Membership holds", sub: "Select Hold on Tracker / Reasoning / procedure followed?" },
  { title: "New programming blocks", sub: "Testing result / New block intention + progressions" },
  { title: "Lumin alerts check in", sub: "Check all your own clients / Action plan" },
  { title: "Leave check in / cover", sub: "" },
  { title: "Action steps", sub: "" },
];

export type MemberInput = {
  name: string;
  coach: string | null;
  type: string | null;
  status: string;
  block_start: string | null;
  block_weeks: number;
  hold_start: string | null;
  hold_weeks: number | null;
  notes: string | null;
};
