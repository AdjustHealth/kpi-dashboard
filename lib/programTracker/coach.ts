import { PROGRAM_TRACKER_COACHES } from "@/lib/programTracker/types";

/**
 * Fallback only — the real mapping is gym_coaches.login_email (see
 * coachNameForLogin in ./db.ts). Until a coach's login email is filled in,
 * this guesses from the email's local part (e.g. "dean@…" -> "Dean"),
 * same heuristic as the Home hub's greeting.
 */
export function coachNameForUser(email: string | null | undefined): string | null {
  if (!email) return null;
  const local = email.split("@")[0].split(/[._-]/)[0].toLowerCase();
  return PROGRAM_TRACKER_COACHES.find((c) => c.toLowerCase() === local) ?? null;
}
