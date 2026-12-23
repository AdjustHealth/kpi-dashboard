/**
 * Digits only (country code included) — GoHighLevel's own phone field is
 * already E.164 (+61...) in every lead seen so far, so this is mostly just
 * stripping the "+". Kept separate from sync.ts (which pulls in
 * "server-only" + network calls) so it stays plain and unit-testable —
 * Phase 2's Nookal-side matching will need the exact same normalization
 * applied to Nookal's "Mobile" column, and that's a decision for whoever
 * builds that phase, not something to silently bake into the sync job.
 */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}
