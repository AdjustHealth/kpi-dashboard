import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { recentWeeks, financialYearToDateWeeks } from "@/lib/week";
import { cvaTierBucket, CvaTier } from "@/lib/cvaTier";
import { retentionPct } from "@/lib/providerData";
import { isRescheduleNote, isCancellationExcludedFromStats } from "@/lib/nookal/parsers";
import { CancellationEventRow } from "@/components/clinic/CancellationsTable";
import { cumulativeSum } from "@/lib/calc";

export interface ClinicWeekRow {
  week_ending: string;
  [key: string]: unknown;
}

export async function getClinicHistory(week: string, historyWeeks = 12): Promise<ClinicWeekRow[]> {
  const supabase = await createClient();
  const weeks = recentWeeks(week, historyWeeks);
  const { data } = await supabase.from("weekly_kpis").select("*").in("week_ending", weeks);
  const byWeek = new Map((data ?? []).map((r) => [r.week_ending as string, r as ClinicWeekRow]));
  return weeks.map((w) => byWeek.get(w) ?? { week_ending: w });
}

/**
 * Podiatry revenue since the start of the current Australian financial
 * year (1 July) through `week` — replaces the old manually-entered m_pod_ytd
 * figure. A straight sum of the weekly m_pod_rev figures (themselves each
 * half of the real fortnightly total), not a separately-reconciled
 * authoritative number — if that ever needs to be reconciled against the
 * podiatrist's own invoicing again, this is the place to adjust.
 */
export async function getPodiatryYtdRevenue(week: string): Promise<number> {
  const history = await getClinicHistory(week, financialYearToDateWeeks(week));
  return cumulativeSum(history, "m_pod_rev");
}

export async function getClinicTargets(): Promise<Record<string, unknown>> {
  const supabase = await createClient();
  const { data } = await supabase.from("clinic_targets").select("values").eq("id", "clinic").maybeSingle();
  return data?.values ?? {};
}

/** Role-level target sets ("providers" / "senior" / "admin"), keyed by group id — see lib/targetsSchema.ts. */
export async function getRoleTargets(): Promise<Record<string, Record<string, unknown>>> {
  const supabase = await createClient();
  const { data } = await supabase.from("role_targets").select("id, values");
  const out: Record<string, Record<string, unknown>> = {};
  for (const row of data ?? []) {
    out[row.id as string] = (row.values as Record<string, unknown>) ?? {};
  }
  return out;
}

export interface ClinicWideCvaRollup {
  avgCva: number | null;
  avgNcva: number | null;
  /** TPR is already a per-provider total (e.g. 5 consults x $100 = $500) — the clinic-wide figure averages those totals across providers, it doesn't sum them again. */
  avgTpr: number | null;
  providerCount: number;
}

export interface ProviderNewClients {
  providerName: string;
  names: string[];
}

function average(values: number[]): number | null {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/**
 * A clinic-level rollup of provider CVA/NCVA/TPR — no dedicated Weekly
 * Input field for this exists, so it's computed on the fly from that
 * week's provider_weekly rows rather than typed in separately.
 */
export async function getClinicWideCvaRollup(week: string): Promise<ClinicWideCvaRollup> {
  const supabase = await createClient();
  const [providersResult, weeklyResult] = await Promise.all([
    supabase.from("providers").select("id, role").eq("active", true),
    supabase.from("provider_weekly").select("provider_id, metrics").eq("week_ending", week),
  ]);
  const clinicianIds = new Set(
    (providersResult.data ?? []).filter((p) => p.role !== "admin").map((p) => p.id as string)
  );
  const rows = (weeklyResult.data ?? []).filter((r) => clinicianIds.has(r.provider_id as string));

  const cvas = rows.map((r) => (r.metrics as Record<string, unknown>)?.ucva).filter((v): v is number => typeof v === "number");
  const ncvas = rows.map((r) => (r.metrics as Record<string, unknown>)?.ncva).filter((v): v is number => typeof v === "number");
  const tprs = rows.map((r) => (r.metrics as Record<string, unknown>)?.tpr).filter((v): v is number => typeof v === "number");

  return {
    avgCva: average(cvas),
    avgNcva: average(ncvas),
    avgTpr: average(tprs),
    providerCount: cvas.length,
  };
}

export interface ProviderCvaSeries {
  providerName: string;
  role: string;
  /** CVA-tier bucket (lib/cvaTier.ts) — used to color multi-provider comparison charts by tier instead of one hue per person. */
  tier: CvaTier | null;
  points: { week_ending: string; value: number | null }[];
}

/** Each active clinician's own value for a given provider_weekly.metrics key over time, for a per-provider comparison chart. */
export async function getProviderMetricHistory(
  week: string,
  historyWeeks: number,
  metricKey: string
): Promise<ProviderCvaSeries[]> {
  const supabase = await createClient();
  const weeks = recentWeeks(week, historyWeeks);
  const [providersResult, weeklyResult] = await Promise.all([
    supabase.from("providers").select("id, name, role, targets").eq("active", true).order("sort_order"),
    supabase.from("provider_weekly").select("provider_id, week_ending, metrics").in("week_ending", weeks),
  ]);
  const providers = (providersResult.data ?? []) as { id: string; name: string; role: string; targets: Record<string, unknown> | null }[];
  const rows = (weeklyResult.data ?? []) as { provider_id: string; week_ending: string; metrics: Record<string, unknown> }[];
  const byProviderWeek = new Map(rows.map((r) => [`${r.provider_id}:${r.week_ending}`, r.metrics]));

  return providers
    .filter((p) => p.role !== "admin")
    .map((p) => ({
      providerName: p.name,
      role: p.role,
      tier: cvaTierBucket({ role: p.role, targets: p.targets }),
      points: weeks.map((w) => {
        const v = byProviderWeek.get(`${p.id}:${w}`)?.[metricKey];
        return { week_ending: w, value: typeof v === "number" ? v : null };
      }),
    }))
    .filter((s) => s.points.some((pt) => pt.value !== null));
}

/** Each clinician's list of new patients this week (from the Clients & Cases upload), for the director to review. */
export async function getNewClientsByProvider(week: string): Promise<ProviderNewClients[]> {
  const supabase = await createClient();
  const [providersResult, weeklyResult] = await Promise.all([
    supabase.from("providers").select("id, name, role").eq("active", true).order("sort_order"),
    supabase.from("provider_weekly").select("provider_id, metrics").eq("week_ending", week),
  ]);
  const providers = (providersResult.data ?? []) as { id: string; name: string; role: string }[];
  const metricsByProvider = new Map(
    (weeklyResult.data ?? []).map((r) => [r.provider_id as string, r.metrics as Record<string, unknown>])
  );

  return providers
    .filter((p) => p.role !== "admin")
    .map((p) => {
      const names = metricsByProvider.get(p.id)?.new_patient_names;
      return { providerName: p.name, names: Array.isArray(names) ? (names as string[]) : [] };
    })
    .filter((p) => p.names.length > 0);
}

export interface AdminTeamRow {
  providerId: string;
  providerName: string;
  metrics: Record<string, unknown>;
}

/**
 * Every active admin staff member's own cancellation-handling stats for one
 * week, side by side — matches the original spreadsheet's "admin team"
 * comparison tab (Cancellations Handled / Not Rebooked / Reschedule Rate /
 * etc., one row per person). retention_pct is synthetic (see
 * lib/providerData.ts's retentionPct), same as every other admin/provider page.
 */
export async function getAdminTeamComparison(week: string): Promise<AdminTeamRow[]> {
  const supabase = await createClient();
  const [providersResult, weeklyResult] = await Promise.all([
    supabase.from("providers").select("id, name").eq("role", "admin").eq("active", true).order("sort_order"),
    supabase.from("provider_weekly").select("provider_id, metrics").eq("week_ending", week),
  ]);
  const metricsByProvider = new Map(
    (weeklyResult.data ?? []).map((r) => [r.provider_id as string, (r.metrics as Record<string, unknown>) ?? {}])
  );
  return ((providersResult.data ?? []) as { id: string; name: string }[]).map((p) => {
    const metrics = metricsByProvider.get(p.id) ?? {};
    return {
      providerId: p.id,
      providerName: p.name,
      metrics: { ...metrics, retention_pct: retentionPct(metrics) },
    };
  });
}

export interface NewPatientRetention {
  /** How many weeks back "new" was measured from — the retention window. */
  lookbackWeeks: number;
  /** Patients marked new in that week. */
  newPatientCount: number;
  /** Of those, how many have had at least one visit (any provider, any reason) since. */
  retainedCount: number;
  retentionPct: number | null;
}

/**
 * % of patients who were new `lookbackWeeks` ago who've had at least one
 * visit since — a simple, transparent proxy for new-patient retention that
 * doesn't need a full per-client attendance ledger: "new" comes from
 * provider_weekly.metrics.new_patient_names (Clients & Cases upload),
 * "still showing up" comes from weekly_kpis.clients_seen_names (every
 * distinct client on that week's Activity Report), unioned across the weeks
 * since. Name-matched, so a client whose name is entered inconsistently
 * between reports won't match — same caveat as everywhere else names are
 * cross-referenced in this app.
 */
export async function getNewPatientRetention(week: string, lookbackWeeks = 4): Promise<NewPatientRetention> {
  const supabase = await createClient();
  const weeks = recentWeeks(week, lookbackWeeks + 1); // oldest..newest, oldest = the "new patient" week
  const newPatientWeek = weeks[0];
  const sinceWeeks = weeks.slice(1); // every week after the new-patient week, through `week`

  const [newPatientRows, seenRows] = await Promise.all([
    supabase.from("provider_weekly").select("metrics").eq("week_ending", newPatientWeek),
    supabase.from("weekly_kpis").select("clients_seen_names").in("week_ending", sinceWeeks),
  ]);

  const newPatients = new Set<string>();
  for (const row of newPatientRows.data ?? []) {
    const names = (row.metrics as Record<string, unknown> | null)?.new_patient_names;
    if (Array.isArray(names)) for (const n of names) if (typeof n === "string") newPatients.add(n);
  }

  const seenSince = new Set<string>();
  for (const row of seenRows.data ?? []) {
    const names = row.clients_seen_names;
    if (Array.isArray(names)) for (const n of names) if (typeof n === "string") seenSince.add(n);
  }

  const retained = Array.from(newPatients).filter((n) => seenSince.has(n));

  return {
    lookbackWeeks,
    newPatientCount: newPatients.size,
    retainedCount: retained.length,
    retentionPct: newPatients.size > 0 ? retained.length / newPatients.size : null,
  };
}

/**
 * A provider's own clients who cancelled and had no future booking at
 * all in that cancellation's own report — i.e. they've fallen out of the
 * diary entirely, not just rescheduled to a different day. Director
 * request: surface this on the provider/senior physio meeting page so it
 * gets followed up rather than quietly forgotten.
 *
 * Not scoped to a single week — the whole point is to keep catching anyone
 * who slipped through, however long ago they cancelled, until someone
 * marks it dealt with (not_rebooked_resolved — a manual dismiss, since
 * there's no live sync back to Nookal to know a client's been rebooked).
 * Same "Cancelled status, no next_booking, not a reschedule note"
 * definition already used for the Cancellations tab's red-row styling —
 * DNAs aren't included, matching that precedent. Also excludes whatever the
 * Cancellations/Unretained KPI stats themselves exclude (bulk/whole-plan-
 * cancel notes, corporate screening partners, HotDoc placeholders, stale
 * ghost recurring slots — see isCancellationExcludedFromStats) — otherwise
 * a client whose whole plan was cancelled weeks ago keeps reappearing on
 * this follow-up list forever even though the KPI count (correctly) stopped
 * counting them as needing action. Confirmed against Tayla Cattanach's real
 * data: her weekly Unretained count has read 0 for two months straight
 * while this list kept surfacing the same handful of already-resolved
 * whole-plan cancellations (Bodhi Behan, Sophie Halbert, etc.) every week.
 */
export async function getNotRebookedClients(providerName: string): Promise<CancellationEventRow[]> {
  return getNotRebookedClientsFor(await createClient(), providerName);
}

/**
 * Same Unretained definition as getNotRebookedClients above, against an
 * already-created Supabase client — lets My Dashboard's self-service page
 * (lib/providerIdentity.ts) show a provider their own Unretained list
 * through its admin client, since cancellation_events/no_future_booking_events
 * read access is scoped to Meetings provider-role access, which a
 * practitioner with no Meetings grant can't otherwise read even their own
 * rows through the ordinary RLS-scoped client (same reasoning as
 * getMyWeekCancellations/getMyWeekFollowUps there).
 */
export async function getNotRebookedClientsFor(supabase: SupabaseClient, providerName: string): Promise<CancellationEventRow[]> {
  const [cancellationsResult, noFutureBookingResult] = await Promise.all([
    supabase
      .from("cancellation_events")
      .select("*")
      .eq("provider", providerName)
      .eq("status", "Cancelled")
      .eq("not_rebooked_resolved", false)
      .is("next_booking", null)
      .order("appointment_date", { ascending: false }),
    // Last Attendances Report — a second, distinct way onto this list: the
    // client attended a real appointment (no cancellation at all, e.g.
    // handed from one provider to another) and simply never booked again.
    supabase
      .from("no_future_booking_events")
      .select("*")
      .eq("provider", providerName)
      .eq("not_rebooked_resolved", false)
      .order("last_booking_date", { ascending: false }),
  ]);

  const rows = (cancellationsResult.data ?? []) as CancellationEventRow[];
  const actionable = rows.filter(
    (r) =>
      !(r.note && isRescheduleNote(r.note)) &&
      !isCancellationExcludedFromStats({
        note: r.note,
        caseName: r.case_name,
        client: r.client,
        appointmentDate: r.appointment_date,
        modifiedAt: r.modified_at ?? null,
      })
  );

  const noFutureBookingRows = (noFutureBookingResult.data ?? []) as {
    id: string;
    client: string;
    provider: string | null;
    last_booking_date: string | null;
    booking_type: string | null;
    case_name: string | null;
    discussion_note: string | null;
    flagged_for_discussion: boolean;
    week_ending: string;
  }[];
  const noFutureBooking: CancellationEventRow[] = noFutureBookingRows.map((r) => ({
    id: r.id,
    appointment_date: r.last_booking_date,
    client: r.client,
    provider: r.provider,
    case_name: r.case_name,
    status: "No Future Booking",
    note: r.booking_type ? `Completed a ${r.booking_type} - nothing booked since` : "Nothing booked since their last visit",
    next_booking: null,
    modified_user: null,
    discussion_note: r.discussion_note,
    flagged_for_discussion: r.flagged_for_discussion,
    week_ending: r.week_ending,
  }));

  // Merge both sources, one row per client — a client who's both cancelled
  // without rebooking AND drifted off via a separate case would otherwise
  // show up twice. actionable comes first so a cancellation-based row (it
  // carries a real staff note) wins over a no-future-booking row for the
  // same client, then the result is sorted most-recent-first for display.
  const seen = new Set<string>();
  const merged = [...actionable, ...noFutureBooking].filter((r) => {
    if (seen.has(r.client)) return false;
    seen.add(r.client);
    return true;
  });
  return merged.sort((a, b) => (b.appointment_date ?? "").localeCompare(a.appointment_date ?? ""));
}

export interface DropOutRatePoint {
  week_ending: string;
  value: number | null;
  /** "4 of 13" — the raw counts behind `value`, so the KPI Scorecard can show the percentage isn't being compared to some other count (e.g. Unretained) under a different definition. Null alongside a null value. */
  detail: string | null;
}

/**
 * Drop Out Rate — % of a provider's DISTINCT clients who cancelled in a
 * given week and had no future booking on file at the time (per that
 * week's Cancellations report) — same "genuinely not rebooked" definition
 * as getNotRebookedClients above (excludes reschedule-note cancellations
 * and the same bulk/corporate/stale exclusions as the clinic-wide stats).
 * Deduped by client so someone cancelling several appointments in the same
 * week without rebooking only counts once, per the director's ask.
 * Denominator is that week's distinct cancelling clients — same convention
 * as the existing Unretained % clinic stat (a % of cancellations, not of
 * total caseload, which isn't tracked as a client list anywhere).
 *
 * Deliberately does NOT factor in not_rebooked_resolved (the manual
 * "Dealt with" dismiss on the Unretained follow-up list) — that flag means
 * a staff member acknowledged/actioned the client, not that they actually
 * rebooked. An earlier version of this trend excluded resolved rows on the
 * theory that resolving implies rebooking, which in practice just made
 * every week's rate quietly decay to 0% a few weeks later as admin worked
 * through their to-do list, regardless of whether the client ever came
 * back — a real client outcome (next_booking) is the only signal that
 * should move this number, so each week's rate is now a fixed historical
 * fact once its report is uploaded, same as every other Cancellations-
 * report-derived KPI.
 */
export interface DropOutRateRow {
  week_ending: string;
  client: string;
  next_booking: string | null;
}

/**
 * Pure aggregation, split out from getDropOutRateHistory below purely so it
 * can be unit-tested without a real Supabase client — rows should already be
 * filtered down to real, countable cancellations (not reschedules/excluded)
 * before being passed in here.
 */
export function computeDropOutRateByWeek(rows: DropOutRateRow[], weeks: string[]): DropOutRatePoint[] {
  return weeks.map((week_ending) => {
    const weekRows = rows.filter((r) => r.week_ending === week_ending);
    const clients = new Set(weekRows.map((r) => r.client));
    if (clients.size === 0) return { week_ending, value: null, detail: null };
    // A client "dropped out" only if NONE of their rows this week show a
    // future booking -- the real bug: building this set from "any row with
    // next_booking === null" instead counted a client as dropped out even
    // when a DIFFERENT cancellation of theirs that same week was rebooked,
    // inflating the rate for anyone who cancelled more than once in a week
    // with a mixed outcome.
    const hasBooking = new Set(weekRows.filter((r) => r.next_booking !== null).map((r) => r.client));
    const droppedOut = [...clients].filter((c) => !hasBooking.has(c));
    return { week_ending, value: droppedOut.length / clients.size, detail: `${droppedOut.length} of ${clients.size}` };
  });
}

export async function getDropOutRateHistory(providerName: string, weeks: string[]): Promise<DropOutRatePoint[]> {
  if (weeks.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("cancellation_events")
    .select("week_ending, client, note, next_booking, case_name, appointment_date, modified_at")
    .eq("provider", providerName)
    .eq("status", "Cancelled")
    .in("week_ending", weeks);

  const rows = (data ?? []) as {
    week_ending: string;
    client: string;
    note: string | null;
    next_booking: string | null;
    case_name: string | null;
    appointment_date: string | null;
    modified_at: string | null;
  }[];
  const notRescheduled = rows.filter(
    (r) =>
      !(r.note && isRescheduleNote(r.note)) &&
      !isCancellationExcludedFromStats({
        note: r.note,
        caseName: r.case_name,
        client: r.client,
        appointmentDate: r.appointment_date,
        modifiedAt: r.modified_at,
      })
  );

  return computeDropOutRateByWeek(notRescheduled, weeks);
}
