import { createProgramTrackerAdminClient } from "./supabaseAdmin";
import { recordGymSnapshot } from "./snapshots";
import { gymCounts } from "./summary";
import { Member } from "./types";

/**
 * Live count of paid gym members, read straight from the Program Tracker
 * (same admin client the Adjust Gym pages use) rather than any stored
 * weekly_kpis figure, so it's always current. Same "Total paid" definition
 * as the Adjust Gym Dashboard's own headline — active members whose type
 * actually bills (excludes Online/Sponsored). Shared by the Revenue page's
 * "Paid Gym Members" tile and the Senior Physio page's auto-synced
 * Memberships specialty metric, so both read the exact same number. Each
 * read also saves this week's snapshot (gym_weekly_snapshots), so the Gym
 * Dashboard's trend fills in even in weeks nobody opens it.
 * Returns null if the Program Tracker can't be reached.
 */
export async function getPaidGymMemberCount(): Promise<number | null> {
  try {
    const trackerSupabase = createProgramTrackerAdminClient();
    const { data, error } = await trackerSupabase.from("members").select("status, type, hold_start");
    if (error) return null;
    const counts = gymCounts((data ?? []) as Pick<Member, "status" | "type" | "hold_start">[]);
    await recordGymSnapshot(counts);
    return counts.paid;
  } catch {
    return null;
  }
}
