import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentMembersQuery } from "./db";
import { recordGymSnapshot } from "./snapshots";
import { gymCounts } from "./summary";
import { Member } from "./types";

/**
 * Live count of paid gym members, read straight from gym_members rather
 * than any stored weekly_kpis figure, so it's always current. Same "Total
 * paid" definition as the Adjust Gym Dashboard's own headline — active
 * members whose type actually bills (excludes Online/Sponsored). Shared by
 * the Revenue page's "Paid Gym Members" tile and the Senior Physio page's
 * auto-synced Memberships specialty metric, so both read the exact same
 * number. Each read also saves this week's snapshot (gym_weekly_snapshots),
 * so the Gym Dashboard's trend fills in even in weeks nobody opens it.
 *
 * Uses the admin client on purpose: people who see those two pages don't
 * necessarily hold the Adjust Gym grant, and all they get from here is a
 * single number (three non-identifying columns, counted server-side) —
 * exactly what they saw before gym data moved into this database.
 * Returns null if the count can't be read.
 */
export async function getPaidGymMemberCount(): Promise<number | null> {
  try {
    const { data, error } = await currentMembersQuery(createAdminClient(), "status, type, hold_start");
    if (error) return null;
    const counts = gymCounts((data ?? []) as unknown as Pick<Member, "status" | "type" | "hold_start">[]);
    await recordGymSnapshot(counts);
    return counts.paid;
  } catch {
    return null;
  }
}
