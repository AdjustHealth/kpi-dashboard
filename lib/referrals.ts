/**
 * Pure "is this one overdue" logic for the Referral Tracker page — kept out
 * of the page component so it's unit-testable without a Supabase client.
 * Dates are plain "YYYY-MM-DD" strings throughout (lexical compare = date
 * compare), matching how Postgres `date` columns come back over the wire.
 */
export interface ReferralFlagInput {
  outcome: string;
  referral_date: string;
  phone_call_date: string | null;
  follow_up_due_date: string | null;
  follow_up_call_date: string | null;
}

export type ReferralFlag = "needs_first_call" | "follow_up_overdue" | null;

/**
 * A closed lead (booked or declined) is never flagged. Otherwise: no phone
 * call logged yet, and the referral didn't come in today, means the first
 * call is overdue; a follow-up due date that's passed with no second call
 * logged means the follow-up is overdue. Mirrors exactly what the old
 * sheet's own "F/U Wed" column already meant — not a new policy, just
 * automating the admin team's existing due-date convention.
 */
export function referralFlag(r: ReferralFlagInput, today: string): ReferralFlag {
  if (r.outcome === "booked" || r.outcome === "declined") return null;
  if (!r.phone_call_date) {
    return r.referral_date < today ? "needs_first_call" : null;
  }
  if (r.follow_up_due_date && !r.follow_up_call_date && r.follow_up_due_date < today) {
    return "follow_up_overdue";
  }
  return null;
}
