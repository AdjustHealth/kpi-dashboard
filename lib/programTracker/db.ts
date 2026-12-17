import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coachNameForUser } from "./coach";
import { calcDueStatus, effectiveStatus, holdEndOf } from "./date";
import { Member } from "./types";

/**
 * Adjust Gym's tables in this app's own database (migration
 * 0081_adjust_gym_tables.sql). Pages and routes reach them through the
 * logged-in user's session client, so RLS (the "adjust_gym" section grant)
 * applies. The only exceptions are the self-service My Dashboard counts and
 * the paid-member headline number, which use the admin client for a narrow,
 * read-only query each — see their own comments.
 */
export const GYM_TABLES = {
  members: "gym_members",
  archive: "gym_archive",
  meetings: "gym_meetings",
  coaches: "gym_coaches",
} as const;

/** Members still on the tracker — cancelled members are kept (cancelled_at set) but never listed or counted. */
export function currentMembersQuery(supabase: SupabaseClient, columns = "*") {
  return supabase.from(GYM_TABLES.members).select(columns).is("cancelled_at", null);
}

/** due_status depends on today's date, so it's always recomputed on read, never trusted from the stored column. */
export function withLiveDueStatus(members: Member[]): Member[] {
  return members.map((m) => ({ ...m, due_status: calcDueStatus(m.next_due, effectiveStatus(m), holdEndOf(m)) }));
}

/**
 * The coach name for a login: an exact gym_coaches.login_email match first,
 * then the original first-name-from-email guess while login emails haven't
 * been filled in yet. Never throws — a failed lookup just falls back.
 */
export async function coachNameForLogin(supabase: SupabaseClient, email: string | null | undefined): Promise<string | null> {
  if (!email) return null;
  try {
    const { data } = await supabase.from(GYM_TABLES.coaches).select("name").eq("login_email", email.toLowerCase()).maybeSingle();
    const name = (data as { name?: string } | null)?.name;
    if (name) return name;
  } catch {
    // fall through to the heuristic
  }
  return coachNameForUser(email);
}
