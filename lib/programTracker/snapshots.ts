import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { shiftWeek } from "@/lib/week";
import { currentWeekEnding } from "./snapshotWeek";
import { GymCounts, isPaidType } from "./summary";

export const SNAPSHOTS_TABLE = "gym_weekly_snapshots";

export interface GymSnapshot {
  week_ending: string;
  paid: number;
  active: number;
  on_hold: number;
  paid_by_type: Record<string, number>;
  recorded_at: string;
}

/**
 * Saves this week's counts (overwriting earlier counts from the same week),
 * so "vs last week" and the trend line have history to read. Uses the admin
 * client because the table has no write policies; never throws, since a
 * failed save must not break the page that triggered it.
 */
export async function recordGymSnapshot(counts: GymCounts): Promise<void> {
  try {
    const paid_by_type = Object.fromEntries(Object.entries(counts.activeByType).filter(([t]) => isPaidType(t)));
    await createAdminClient()
      .from(SNAPSHOTS_TABLE)
      .upsert(
        { week_ending: currentWeekEnding(), paid: counts.paid, active: counts.active, on_hold: counts.onHold, paid_by_type, recorded_at: new Date().toISOString() },
        { onConflict: "week_ending" }
      );
  } catch {
    // best effort
  }
}

/** The last `weeks` weeks of snapshots up to and including this one, oldest first. Empty if the table isn't there yet. */
export async function recentSnapshots(supabase: SupabaseClient, weeks = 12): Promise<GymSnapshot[]> {
  try {
    const thisWeek = currentWeekEnding();
    const { data, error } = await supabase
      .from(SNAPSHOTS_TABLE)
      .select("*")
      .gte("week_ending", shiftWeek(thisWeek, -(weeks - 1)))
      .lte("week_ending", thisWeek)
      .order("week_ending", { ascending: true });
    if (error) return [];
    return (data ?? []) as GymSnapshot[];
  } catch {
    return [];
  }
}
