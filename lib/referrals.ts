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
  follow_up_call_date: string | null;
}

export type ReferralFlag = "needs_first_call" | "follow_up_overdue" | null;

/**
 * No admin-set "follow-up due" date (there's nothing left to type into the
 * tracker at all — every step is a checkbox that stamps its own date) —
 * instead, a follow-up becomes due this many days after the first phone
 * call, the same rough cadence as the old sheet's own "F/U Wed" column.
 */
const FOLLOW_UP_DUE_DAYS = 7;

function addDays(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * A closed lead (booked or declined) is never flagged. Otherwise: no phone
 * call logged yet, and the referral didn't come in today, means the first
 * call is overdue; more than FOLLOW_UP_DUE_DAYS since that first call with
 * no second call logged means the follow-up is overdue.
 */
export function referralFlag(r: ReferralFlagInput, today: string): ReferralFlag {
  if (r.outcome === "booked" || r.outcome === "declined") return null;
  if (!r.phone_call_date) {
    return r.referral_date < today ? "needs_first_call" : null;
  }
  if (!r.follow_up_call_date && addDays(r.phone_call_date, FOLLOW_UP_DUE_DAYS) < today) {
    return "follow_up_overdue";
  }
  return null;
}
