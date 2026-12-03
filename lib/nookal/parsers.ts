import {
  extractSection,
  extractSectionTotalRow,
  parseCsvRows,
  parseNookalDate,
  parseNumber,
  parsePercent,
  rowToRecord,
} from "@/lib/nookal/csv";
import { categorizePayer, PayerCategory } from "@/lib/nookal/payerCategories";
import {
  ActivityReportResult,
  AgedDebtorsReportResult,
  BusinessPerformanceReportResult,
  CancellationsReportResult,
  ClientsAndCasesReportResult,
  OccupancyReportResult,
  ProvidersAndPracticeReportResult,
} from "@/lib/nookal/types";

const EMPTY_PAYER_TOTALS: Record<PayerCategory, number> = {
  private: 0,
  medicare: 0,
  dva: 0,
  workcover: 0,
  ndis: 0,
  other: 0,
};

const JBV_PATTERN = /jbv/i;
const JBV_SUB_PATTERN = /sub/i;
const JBV_INIT_PATTERN = /init/i;

/**
 * Clinic-wide specialty consult categories from the director's own
 * "SPECIALTY SERVICES CONSULTATIONS" tracker — matched against the same
 * Case/Item text as JBV, independent of which provider saw the client.
 * Women's Health items use a standalone "WH" token (e.g. "Private - WH
 * Physio", "Private Initial WH 60 min 500") — confirmed against a real
 * export.
 */
const SPECIALTY_CATEGORY_PATTERNS: Record<string, RegExp> = {
  vestibular: /vestib/i,
  headaches: /headache|tmj/i,
  paeds: /paed|pediatric/i,
  womens_health: /\bwh\b|women/i,
  hydro: /hydro/i,
};

// A client whose Case is named after a specialty (e.g. "WC HYDRO - Right
// lower leg") can also have an unrelated "Travel" line item under that same
// Case — Case+Item text together would wrongly match hydro even though a
// travel charge (what's billed for driving to the pool) isn't a consult of
// any kind. Confirmed against the real 11/7 Activity Report (Peter
// Walmsley's "WC Travel" row inflating the Hydro count).
const TRAVEL_ITEM_PATTERN = /travel/i;

/**
 * 3rd-party-funded gym/group-exercise service items — the director's own
 * fixed list of what counts as "3rd Party Gym Revenue" (previously a manual
 * weekly figure she added up by hand from these same item names). Matched
 * against the Item column only (not Case+Item like the specialty patterns
 * above) since these are specific billable service names, confirmed against
 * real exports: "Adjust Gym Membership (Weekly)" item, "WC Physio Group
 * Exercise Sessions 100106", "WC EXPHYS Group Exercise Session 300401" (the
 * trailing number is a billing code that varies — matched by prefix), and
 * "NDIS Program Management – Physio (Non-F2F)". "Adjust Move Strong
 * Membership (Weekly)" hasn't actually appeared as an item name in any real
 * export seen so far (kept in case it ever does); same for the DVA
 * EXPHYS/Physio Group Class and NDIS Core Supports Group Physio patterns —
 * all matched on the director's given wording as closely as possible but
 * unverified against a real row.
 *
 * Deliberately NOT matched despite superficially looking gym-related: "WC
 * Subs Gym"/"WC Initial Gym" — these are individual physio consultations
 * that happen to take place in the gym space, not gym membership/group
 * revenue (confirmed with the director 14/8/26 after a first attempt to
 * add them wrongly inflated two weeks' figures — don't re-add without
 * asking again).
 *
 * See ADJUST_GYM_MEMBERSHIP_INVOICE_TYPE below for the other half of this
 * calc — some 3rd-party members bill under the exact same generic "GYM ...
 * Private Subs..." item as a real private Glofox member (the "differently-
 * named item" reasoning that used to live in this comment turned out to be
 * wrong — confirmed 23/8/26 against real Judith Vesco/"Move Strong" rows).
 * The Item column alone can't tell those two apart; only the Invoice Type
 * column can.
 */
const GYM_3RD_PARTY_ITEM_PATTERNS: RegExp[] = [
  /adjust gym membership/i,
  /adjust move strong membership/i,
  /dva\s*exphys\s*group\s*class/i,
  /dva\s*physio\s*group\s*class/i,
  /ndis\s*core\s*supports\s*group\s*physio/i,
  /ndis\s*idl\s*virtual\s*prog/i,
  /ndis\s*program\s*management.*non.f2f/i,
  /wc\s*exphys\s*group\s*exercise/i,
  /wc\s*physio\s*group\s*exercise/i,
];

/**
 * A real, dedicated Nookal payer/invoice-type entry (confirmed in the
 * Activity Report's own Parameters "Payers" list) — a member funded under
 * this plan gets billed through whatever generic item code applies (often
 * the same "GYM Private Subs..."/"GYM TL Private Subs..." item a private
 * Glofox member would also use), so the Invoice Type column is the only
 * reliable signal for these, independent of GYM_3RD_PARTY_ITEM_PATTERNS.
 * A genuine private member's Invoice Type is "Private", not this — no
 * overlap.
 */
const ADJUST_GYM_MEMBERSHIP_INVOICE_TYPE = /^adjust gym membership$/i;

/**
 * Activity Report — revenue detail, one row per invoiced line item.
 *
 * Quirk: the Details section only lists "Service" line items — Classes,
 * Inventory, Passes and Redemptions revenue is excluded even though the
 * file's own Summary table (Type/Subtotal/Tax/Total) includes them. So
 * `totalRevenue` is read from the Summary's "Total" row (always accurate,
 * matches Nookal exactly) while the per-provider/per-payer breakdowns come
 * from Details and will slightly undercount if the practice has meaningful
 * Classes/Inventory/Pass revenue outside of services.
 *
 * `keywordPatterns` lets the caller count rows matching a per-provider
 * specialty keyword (e.g. Marcio's Headache Init/Sub) without hardcoding
 * any specialty name here — same "Case"/"Item" text used for JBV detection.
 */
export function parseActivityReport(
  text: string,
  keywordPatterns: Record<string, RegExp> = {}
): ActivityReportResult {
  const rows = parseCsvRows(text);

  const totalRow = extractSectionTotalRow(rows, "Summary");
  const totalRevenue = totalRow ? parseNumber(totalRow[totalRow.length - 1]) : null;

  const empty: ActivityReportResult = {
    totalRevenue,
    revenueByProvider: {},
    revenueByPayerCategory: { ...EMPTY_PAYER_TOTALS },
    jbvInitialCount: 0,
    jbvSubCount: 0,
    keywordCountsByProvider: {},
    specialtyCounts: Object.fromEntries(
      Object.keys(SPECIALTY_CATEGORY_PATTERNS).map((key) => [key, { total: 0, initial: 0, sub: 0 }])
    ),
    clientsSeenNames: [],
    gym3pRevenue: 0,
    preEmploymentByProvider: {},
  };
  const section = extractSection(rows, "Details");
  if (!section) return empty;

  const revenueByProvider: Record<string, number> = {};
  const revenueByPayerCategory: Record<PayerCategory, number> = { ...EMPTY_PAYER_TOTALS };
  let jbvInitialCount = 0;
  let jbvSubCount = 0;
  let gym3pRevenue = 0;
  const keywordCountsByProvider: Record<string, Record<string, number>> = {};
  for (const name of Object.keys(keywordPatterns)) keywordCountsByProvider[name] = {};
  const specialtyCounts: Record<string, { total: number; initial: number; sub: number }> = Object.fromEntries(
    Object.keys(SPECIALTY_CATEGORY_PATTERNS).map((key) => [key, { total: 0, initial: 0, sub: 0 }])
  );
  const clientsSeen = new Set<string>();
  // This week's pre-employment/corporate-screening rows, per provider — the
  // same population Nookal's own UCVA excludes and PVA now needs to too
  // (see PVA_excl_pre_employment). Fed into a weekly ledger
  // (pre_employment_activity_weekly) that a trailing-52-week sum turns into
  // the rolling-12-month subtraction, so the director doesn't need a
  // separate Payers-filtered 12-month export every week for this.
  const preEmploymentByProvider: Record<string, { services: number; clientNames: Set<string> }> = {};

  for (const row of section.rows) {
    const r = rowToRecord(section.header, row);
    const amount = parseNumber(r["Amount"]);
    const provider = r["Staff"];
    const itemText = `${r["Case"] ?? ""} ${r["Item"] ?? ""}`;
    // Same Nookal "Client" -> "Patient" rename as the Cancellations Report
    // Details section (confirmed against a real 08/2026 export) — accept
    // either.
    const clientName = r["Client"] || r["Patient"];
    if (clientName) clientsSeen.add(clientName);

    if (amount !== null) {
      if (provider) revenueByProvider[provider] = (revenueByProvider[provider] ?? 0) + amount;
      revenueByPayerCategory[categorizePayer(r["Invoice Type"])] += amount;
    }

    if (JBV_PATTERN.test(itemText)) {
      if (JBV_SUB_PATTERN.test(itemText)) jbvSubCount += 1;
      else if (JBV_INIT_PATTERN.test(itemText)) jbvInitialCount += 1;
    }

    if (
      amount !== null &&
      (GYM_3RD_PARTY_ITEM_PATTERNS.some((p) => p.test(r["Item"] ?? "")) ||
        ADJUST_GYM_MEMBERSHIP_INVOICE_TYPE.test(r["Invoice Type"] ?? ""))
    ) {
      gym3pRevenue += amount;
    }

    for (const [key, pattern] of Object.entries(SPECIALTY_CATEGORY_PATTERNS)) {
      if (!pattern.test(itemText)) continue;
      if (TRAVEL_ITEM_PATTERN.test(r["Item"] ?? "")) continue;
      specialtyCounts[key].total += 1;
      if (JBV_SUB_PATTERN.test(itemText)) specialtyCounts[key].sub += 1;
      else if (JBV_INIT_PATTERN.test(itemText)) specialtyCounts[key].initial += 1;
    }

    if (provider) {
      for (const [name, pattern] of Object.entries(keywordPatterns)) {
        if (pattern.test(itemText)) {
          keywordCountsByProvider[name][provider] = (keywordCountsByProvider[name][provider] ?? 0) + 1;
        }
      }

      if (CORPORATE_SCREENING_PATTERN.test(itemText)) {
        if (!preEmploymentByProvider[provider]) preEmploymentByProvider[provider] = { services: 0, clientNames: new Set() };
        preEmploymentByProvider[provider].services += 1;
        if (clientName) preEmploymentByProvider[provider].clientNames.add(clientName);
      }
    }
  }

  return {
    totalRevenue,
    revenueByProvider,
    revenueByPayerCategory,
    jbvInitialCount,
    jbvSubCount,
    keywordCountsByProvider,
    specialtyCounts,
    clientsSeenNames: Array.from(clientsSeen),
    gym3pRevenue,
    preEmploymentByProvider: Object.fromEntries(
      Object.entries(preEmploymentByProvider).map(([name, v]) => [name, { services: v.services, clientNames: Array.from(v.clientNames) }])
    ),
  };
}

/**
 * Occupancy Report — per-provider scheduled vs. occupied minutes.
 *
 * Two real-world quirks, both confirmed against the director's own sheet
 * (which reports neither raw): a provider who saw zero patients that week
 * (services = 0 — on leave, block-booked-but-all-cancelled, etc.) gets a
 * meaningless raw Occupancy figure (Nookal still divides by whatever's on
 * the roster) — the sheet reports these as blank/not-tracked rather than a
 * number, so occupancyPct is null here too. A provider who DID see patients
 * can still read over 100% (occupied minutes exceeding scheduled minutes —
 * a Nookal roster/scheduling mismatch, not a real >100% occupancy) — the
 * sheet caps these at 100% instead of showing the inflated figure.
 */
export function parseOccupancyReport(text: string): OccupancyReportResult {
  const rows = parseCsvRows(text);
  const section = extractSection(rows, "Summary");
  const byProvider: OccupancyReportResult["byProvider"] = {};
  if (!section) return { byProvider };

  for (const row of section.rows) {
    const r = rowToRecord(section.header, row);
    const provider = r["Provider"];
    if (!provider) continue;
    const services = parseNumber(r["Services"]);
    let occupancyPct = parsePercent(r["Occupancy"]);
    if (!services) occupancyPct = null;
    else if (occupancyPct !== null && occupancyPct > 1) occupancyPct = 1;
    byProvider[provider] = {
      occupancyPct,
      scheduledMinutes: parseNumber(r["Scheduled Minutes"]),
      occupiedMinutes: parseNumber(r["Occupied"]),
      services,
    };
  }
  return { byProvider };
}

// A cancellation's Note field containing "RSX"/"RX" is staff explicitly
// tagging it as a rescheduled/"saved" cancellation — the real business
// definition of "Reschedule Rate (Save Rate)". Just having a future Next
// Booking date is NOT the same thing (a client can have a future
// appointment already on the books without this specific cancellation
// having been "saved" by staff intervention).
//
// Real notes write this inline after the client's name ("Kurt Matthes rsx
// to Thurs 3.30pm"), not as a leading tag — verified against the 18/7/2026
// Cancellations Report, where an anchored ^rsx pattern matched almost none
// of ~15 genuine "rsx" notes in the file. A few notes use the tag to say
// the client declined ("doesn't want to rsx", "didn't want to rsx") —
// those must NOT count as rescheduled, hence the negation exclusion.
//
// The negation pattern originally only caught "don't/doesn't/didn't want to
// rsx" — real notes have several other ways of saying a reschedule was
// discussed/offered/planned but never actually confirmed, which all
// slipped through as false positives and inflated admin Reschedule Rate
// well past anything the director had seen historically (which is exactly
// why the 30% target existed). Confirmed against the real 18/7
// Cancellations data — every one of these phrasings showed up for real:
//   - explicit declines: "declined rsx", "offered rsx but declined"
//   - "can't/not able/not wanting ... rsx" (with or without "to" — real
//     notes write both "can't rsx" and "not able to rsx")
//   - "offering/offered [a] rsx" — an offer, not a confirmed outcome
//   - "to rsx" as an infinitive ("will call back tomorrow to rsx", "lm to
//     rsx to Tuesday") — the "to" sits BEFORE the tag, meaning "planning
//     to reschedule", the opposite of the confirmed "rsx to Thurs 3.30pm"
//     construction where "to" comes AFTER the tag naming the actual day.
//   - "no rsx" — a flat "not rescheduled" note (e.g. "...doesn't want to
//     commit to this, no rsx, follow up necessary"). Confirmed missed on a
//     real Kelly White cancellation that read exactly this way.
// A bare "rsx" with nothing else DOES still count — the director confirmed
// that's a real (if terse) reschedule note, not a placeholder.
//
// The "offer" branch originally only tolerated "offered a/the rsx" — real
// notes routinely put a pronoun between the verb and the tag ("offered HER
// rsx with Ilan", "offered HIM rsx to same time next week"), which slipped
// straight past the pattern and counted as a confirmed reschedule despite
// being just an offer with no stated outcome. Confirmed against two real
// Koreena Nesbitt cancellations (Renee Malyon, Jenelle Wassef) that staff
// had already manually flagged "Not rsx" in the discussion notes — both
// read exactly this way.
//
// Two more phrasings found the same way (real Koreena Nesbitt notes,
// currently miscounted as confirmed): "will call [back] ... to try and
// rsx"/"...to try and figure out a rsx" (Michelle Aitchison, Susan
// Hulley-Peachey — the latter's discussion note already says "Not rsx -
// DECLINED RX"), and "will keep us updated in regards to ... rsx" (Paul
// Durrington). Deliberately narrow, NOT a blanket "contains will" rule —
// checked against every other real "will"-containing note that DOES
// currently classify true, and a blanket rule would have wrongly flipped
// several genuine confirmations: a client literally named "Will Griffiths"
// ("rx Will Griffiths rx to next week... moved to next week"), and notes
// where "will" describes something unrelated to the reschedule itself
// ("rsx ... to Thurs morning... will give us a call later this week if he
// needs to shift again", "rx. moved to 03/08... as she will be away").
const RESCHEDULE_TAG_PATTERN = /\brsx\b|\brx\b/i;

// These negations hold regardless of anything else in the note — a decline,
// an offer, or a flat "can't/won't" is never a confirmed reschedule no
// matter what comes after it.
const RESCHEDULE_STRONG_NEGATION_PATTERN =
  /declin\w*|\bno\s+(?:rsx|rx)\b|\boffer\w*\s+(?:\w+\s+)?(?:a\s+|the\s+)?(?:rsx|rx)\b|\b(?:can'?t|cannot|can\s+not|won'?t|don'?t|didn'?t|doesn'?t|did\s+not|not\s+able|not\s+wanting)\s+(?:to\s+)?(?:rsx|rx)\b|\bwill\s+call\w*\b[^.]{0,80}?(?:rsx|rx)\b|\bkeep\w*\s+(?:us|you|her|him|them)\s+(?:updated|posted)\b/i;

// "to rsx/rx" is genuinely ambiguous on its own: "will call back tomorrow
// to rsx" is an unconfirmed to-do, but "needed to rx - moved to Monday" is
// staff describing what they already did, with the actual outcome named
// right after. The word "to" before the tag can't tell these apart by
// itself — what can is whether a concrete outcome follows shortly after.
// Confirmed against a real Dayle Cobern note (Natasha Hill: "rx Natasha
// Hill doing filming at work early so needed to rx - moved to Monday")
// that this exact ambiguity had wrongly excluded.
const TO_TAG_PATTERN = /\bto\s+(?:rsx|rx)\b/i;
const CONFIRMED_OUTCOME_NEAR_TO_TAG = /\bto\s+(?:rsx|rx)\b[\s\S]{0,30}?\b(?:moved\s+to|booked\s+(?:in\s+)?for|now\s+booked|now\s+in\s+for)\b/i;

export function isRescheduleNote(note: string): boolean {
  if (!RESCHEDULE_TAG_PATTERN.test(note)) return false;
  if (RESCHEDULE_STRONG_NEGATION_PATTERN.test(note)) return false;
  if (TO_TAG_PATTERN.test(note) && !CONFIRMED_OUTCOME_NEAR_TO_TAG.test(note)) return false;
  return true;
}

/** A note mentions "rsx"/"rx" at all — regardless of verdict. Used to pick out candidates worth sending to the LLM classifier (lib/nookal/rescheduleClassifier.ts) instead of every note in the file. */
export function hasRescheduleTag(note: string): boolean {
  return RESCHEDULE_TAG_PATTERN.test(note);
}

// Corporate Pre-Employment screening partners (Village Road Show, Move OT,
// Biosym, Top Golf, 360 Occupational Health, etc.) show up in the
// Cancellations report like any real client, but a screening no-show/
// reschedule isn't a real clinic retention event — the director confirmed
// these should never count toward Retention Rate (or the cancellation/
// reschedule stats it's derived from). Same population PRE_EMPLOYMENT_PATTERN
// excludes from each provider's NPBR. "Occupational Health" catches cases
// like 360 Occupational Health's own Case name ("Occupational Health
// Assessment") that don't literally say "pre-employment" anywhere, even
// though the appointment type itself does (confirmed real case: Dean
// Walker / Beau Guyler, 360 Occupational Health, Oct 2026 — Case
// "Occupational Health Assessment" slipped through the old pattern and
// counted toward his NPBR). "Top Golf" was already named in this comment
// but never actually in the pattern — added for real now.
const CORPORATE_SCREENING_PATTERN = /village|move\s*ot|biosym|pre[\s-]?employment|occupational health|top\s*golf/i;

// HotDoc's online booking widget can leave behind a placeholder appointment/
// client record (e.g. before it's matched to a real client) — not a real
// cancellation event, so it shouldn't count toward cancellation stats either.
const HOTDOC_PLACEHOLDER_PATTERN = /hotdoc/i;

// Gym Supervision sessions are booked in Nookal under the supervising coach's
// own provider name (several Program Tracker gym coaches, e.g. Lachlan
// Brazier, are also real Nookal practitioners) — but cancelling one isn't a
// clinical cancellation, so it shouldn't inflate that provider's cancelled-
// appointments count or list.
const GYM_SUPERVISION_PATTERN = /gym\s*supervision/i;

// A Note that reads literally "error" (sometimes "error." or "Error -") is
// Nookal's own placeholder for a cancellation whose real note never saved —
// not a staff-written reason, and not something to chase up — so it
// shouldn't appear on the Unretained list or count toward cancellation
// stats. Deliberately anchored to the WHOLE note (not just containing the
// word), so a genuine note like "client said there was an error with their
// booking, rescheduling" still counts normally.
const ERROR_PLACEHOLDER_NOTE_PATTERN = /^error[.\-\s]*$/i;

// Notes matching these patterns mean the whole booking plan was cancelled
// in bulk (e.g. a client leaving, or an admin bulk action) — Nookal can
// produce one Details row per future appointment in that plan, which would
// wildly overcount "this week's cancellations" if each row were counted as
// a real, individual cancellation event.
const BULK_CANCEL_NOTE_PATTERNS = [
  /plan\s*cancel/i,
  /plan\s*cx/i,
  /bulk\s*cancel/i,
  /bulk\s*cx/i,
  /cnx\s*all\b/i,
  /cancel\s*all\b/i,
  /(cnx|cx|cancel)\s*all\s*apps?\s*up\s*to/i,
  /take\s*out\s*all\s*(remaining|future)/i,
];

export function isBulkCancelNote(note: string | undefined): boolean {
  const n = (note ?? "").trim();
  if (!n) return false;
  return BULK_CANCEL_NOTE_PATTERNS.some((re) => re.test(n));
}

// A recurring booking that was cancelled well before this reporting week
// (e.g. a client's whole plan cancelled a month ago) can still produce a
// "Cancelled" Details row for an appointment date that falls inside this
// week — Nookal doesn't remove the ghost slot from the diary. That's not a
// fresh cancellation event *this week*, it's last time's decision carrying
// through. Confirmed against the director's real weekly sheet: filtering
// out any row whose Modified Date is more than STALE_CANCEL_DAYS before its
// own Appointment Date (i.e. it was actioned well in advance, not reacted
// to this week) brought every provider within 0-2 of the sheet's real
// per-provider cancellation count, vs. wildly overcounting before (e.g. one
// provider read 37 raw vs. 20 on the sheet).
const STALE_CANCEL_DAYS = 14;

export function isStaleCancellation(apptDate: Date | null, modifiedDate: Date | null): boolean {
  if (!apptDate || !modifiedDate) return false;
  const daysBeforeAppt = (apptDate.getTime() - modifiedDate.getTime()) / (1000 * 60 * 60 * 24);
  return daysBeforeAppt > STALE_CANCEL_DAYS;
}

/**
 * Same "not a fresh cancellation event this week" exclusions applied when
 * computing the Cancellations/Unretained KPI stats (bulk/whole-plan-cancel
 * notes, corporate screening partners, HotDoc placeholder records, and
 * stale/ghost recurring slots cancelled well before this reporting week) —
 * shared here so any other view built from the same cancellation_events rows
 * (e.g. the live Unretained follow-up list) can stay consistent with the
 * KPI count instead of surfacing rows the stats have already decided don't
 * need action.
 */
export function isCancellationExcludedFromStats(row: {
  note: string | null;
  caseName: string | null;
  client: string;
  appointmentDate: string | null;
  modifiedAt: string | null;
}): boolean {
  if (isBulkCancelNote(row.note ?? undefined)) return true;
  if (CORPORATE_SCREENING_PATTERN.test(row.caseName ?? "")) return true;
  if (HOTDOC_PLACEHOLDER_PATTERN.test(row.caseName ?? "") || HOTDOC_PLACEHOLDER_PATTERN.test(row.client)) return true;
  if (GYM_SUPERVISION_PATTERN.test(row.caseName ?? "")) return true;
  if (ERROR_PLACEHOLDER_NOTE_PATTERN.test((row.note ?? "").trim())) return true;
  const apptDate = row.appointmentDate ? new Date(row.appointmentDate) : null;
  const modifiedDate = row.modifiedAt ? new Date(row.modifiedAt) : null;
  if (isStaleCancellation(apptDate, modifiedDate)) return true;
  return false;
}

/**
 * Cancellations Report. The Summary section's own per-provider Cancellations
 * count is Nookal's raw tally of every Details row, which — as above —
 * substantially overcounts a real week's cancellations, so counts here are
 * computed from Details instead: excluded rows (DNAs, bulk/whole-plan notes,
 * stale carry-through) are dropped, and what's left is grouped by client —
 * a client with several cancelled service-lines from the same underlying
 * decision (e.g. "flu, cancelling everything this week") is one cancellation
 * event, not one per line item. Per client: "rescheduled" if any of their
 * kept rows is RSX/RX-tagged by staff (the real "reschedule rate" signal —
 * a future Next Booking date alone doesn't mean staff "saved" it); else
 * "not rebooked" if none of their kept rows has any future booking at all;
 * "booked within 7 days" if any kept row was rebooked within 7 days of its
 * original appointment date.
 *
 * `isReschedule` defaults to the regex heuristic (isRescheduleNote) but can
 * be swapped for an LLM-backed classifier (see rescheduleClassifier.ts) —
 * applyReport.ts calls this twice: once with the default for a reliable
 * synchronous baseline, then again with an LLM-informed classifier when one
 * is available, since a real language model reads phrasing regex can't
 * anticipate ("just discussed", "offered but declined" in a new wording).
 */
export function parseCancellationsReport(
  text: string,
  isReschedule: (note: string) => boolean = isRescheduleNote
): CancellationsReportResult {
  const rows = parseCsvRows(text);
  const byProvider: CancellationsReportResult["byProvider"] = {};
  const byAdmin: CancellationsReportResult["byAdmin"] = {};

  const summary = extractSection(rows, "Summary");
  if (summary) {
    for (const row of summary.rows) {
      const r = rowToRecord(summary.header, row);
      const provider = r["Provider"];
      if (!provider) continue;
      byProvider[provider] = {
        cancellations: 0,
        dnas: parseNumber(r["DNAs"]) ?? 0,
        completed: parseNumber(r["Completed"]),
        cancellationPct: parsePercent(r["Cancellation %"]),
        dnaPct: parsePercent(r["DNA %"]),
        notRebooked: 0,
        notRebookedPct: null,
        rescheduledCount: 0,
        rescheduleRatePct: null,
        bookedWithin7DaysPct: null,
        eventsCount: 0,
      };
    }
  }

  const detailRows: CancellationsReportResult["detailRows"] = [];

  const details = extractSection(rows, "Details");
  if (details) {
    // Real (non-DNA, non-bulk, non-stale) rows, grouped by provider then by
    // client — the "one event per client" dedup described above.
    const providerClientRows: Record<string, Record<string, ReturnType<typeof rowToRecord>[]>> = {};
    // Same rows, grouped by "Modified User" (the admin who actioned it)
    // then by client — same one-event-per-client dedup, per admin.
    const adminClientRows: Record<string, Record<string, ReturnType<typeof rowToRecord>[]>> = {};

    for (const row of details.rows) {
      const r = rowToRecord(details.header, row);
      const provider = r["Provider"];
      const status = r["Status"];
      const note = r["Note"];
      // Nookal renamed this column from "Client" to "Patient" in the
      // Cancellations Report's Details section at some point (confirmed
      // against a real export dated 08/2026 — every prior week's export
      // used "Client") — accept either so a future rename-back (or
      // inconsistency between exports) doesn't silently zero out every
      // cancellation again.
      const client = r["Client"] || r["Patient"];

      // Every Cancelled/DNA row goes into the raw list for the Cancellations
      // tab, unfiltered — the stats below apply their own dedup/exclusion on
      // top of this same data, but the raw scroll-through view shouldn't.
      if (client && (status === "Cancelled" || status === "Did Not Arrive")) {
        detailRows.push({
          appointmentDate: toIsoDate(parseNookalDate(r["Appointment Date"])),
          client,
          provider: provider ?? null,
          caseName: r["Case"] ?? null,
          status,
          note: note ?? null,
          nextBooking: toIsoDate(parseNookalDate(r["Next Booking"])),
          modifiedUser: r["Modified User"] ?? null,
          modifiedAt: toIsoDate(parseNookalDate(r["Modifed Date"])),
        });
      }

      // DNAs are already counted from the Summary section's DNAs column —
      // they're a different event type from a cancellation.
      if (status !== "Cancelled" || !client) continue;
      if (isBulkCancelNote(note)) continue;
      if (CORPORATE_SCREENING_PATTERN.test(r["Case"] ?? "")) continue;
      if (HOTDOC_PLACEHOLDER_PATTERN.test(r["Case"] ?? "") || HOTDOC_PLACEHOLDER_PATTERN.test(client ?? "")) continue;
      if (GYM_SUPERVISION_PATTERN.test(r["Case"] ?? "")) continue;
      if (ERROR_PLACEHOLDER_NOTE_PATTERN.test((note ?? "").trim())) continue;
      const apptDate = parseNookalDate(r["Appointment Date"]);
      const modifiedDate = parseNookalDate(r["Modifed Date"]);
      if (isStaleCancellation(apptDate, modifiedDate)) continue;

      if (provider) {
        if (!byProvider[provider]) {
          byProvider[provider] = {
            cancellations: 0,
            dnas: 0,
            completed: null,
            cancellationPct: null,
            dnaPct: null,
            notRebooked: 0,
            notRebookedPct: null,
            rescheduledCount: 0,
            rescheduleRatePct: null,
            bookedWithin7DaysPct: null,
            eventsCount: 0,
          };
        }
        ((providerClientRows[provider] ??= {})[client] ??= []).push(r);
      }

      const admin = r["Modified User"];
      if (admin) ((adminClientRows[admin] ??= {})[client] ??= []).push(r);
    }

    const bookedWithin7 = (clientRows: ReturnType<typeof rowToRecord>[]): boolean =>
      clientRows.some((r) => {
        if (!r["Next Booking"]) return false;
        const apptDate = parseNookalDate(r["Appointment Date"]);
        const nextDate = parseNookalDate(r["Next Booking"]);
        if (!apptDate || !nextDate) return false;
        const daysBetween = (nextDate.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24);
        return daysBetween <= 7;
      });
    const daysToNext = (clientRows: ReturnType<typeof rowToRecord>[]): number | null => {
      const days = clientRows
        .filter((r) => r["Next Booking"])
        .map((r) => {
          const apptDate = parseNookalDate(r["Appointment Date"]);
          const nextDate = parseNookalDate(r["Next Booking"]);
          return apptDate && nextDate ? (nextDate.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24) : null;
        })
        .filter((d): d is number => d !== null);
      if (days.length === 0) return null;
      return days.reduce((a, b) => a + b, 0) / days.length;
    };

    for (const [provider, clients] of Object.entries(providerClientRows)) {
      const entry = byProvider[provider];
      const clientEntries = Object.values(clients);
      const t = clientEntries.length;
      entry.cancellations = t;
      entry.eventsCount = t;
      for (const clientRows of clientEntries) {
        const rsx = clientRows.some((r) => isReschedule((r["Note"] ?? "").trim()));
        const hasNext = clientRows.some((r) => Boolean(r["Next Booking"]));
        if (rsx) entry.rescheduledCount += 1;
        else if (!hasNext) entry.notRebooked += 1;
      }
      const within7Count = clientEntries.filter(bookedWithin7).length;
      entry.rescheduleRatePct = t > 0 ? entry.rescheduledCount / t : null;
      entry.notRebookedPct = t > 0 ? entry.notRebooked / t : null;
      entry.bookedWithin7DaysPct = t > 0 ? within7Count / t : null;
    }

    const totalHandledByAnyAdmin = Object.values(adminClientRows).reduce(
      (sum, clients) => sum + Object.keys(clients).length,
      0
    );

    for (const [admin, clients] of Object.entries(adminClientRows)) {
      const clientEntries = Object.values(clients);
      const t = clientEntries.length;
      let notRebooked = 0;
      let rescheduledCount = 0;
      for (const clientRows of clientEntries) {
        const rsx = clientRows.some((r) => isReschedule((r["Note"] ?? "").trim()));
        const hasNext = clientRows.some((r) => Boolean(r["Next Booking"]));
        if (rsx) rescheduledCount += 1;
        else if (!hasNext) notRebooked += 1;
      }
      const within7Count = clientEntries.filter(bookedWithin7).length;
      const avgDays = clientEntries.map(daysToNext).filter((d): d is number => d !== null);
      byAdmin[admin] = {
        cancellationsHandled: t,
        notRebooked,
        rescheduledCount,
        rescheduleRatePct: t > 0 ? rescheduledCount / t : null,
        notRebookedPct: t > 0 ? notRebooked / t : null,
        bookedWithin7DaysPct: t > 0 ? within7Count / t : null,
        pctOfTotalClinicCx: totalHandledByAnyAdmin > 0 ? t / totalHandledByAnyAdmin : null,
        avgDaysToNextBooking: avgDays.length > 0 ? avgDays.reduce((a, b) => a + b, 0) / avgDays.length : null,
      };
    }
  }

  return { byProvider, byAdmin, detailRows };
}

function toIsoDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/**
 * Last Attendances Report — clients whose most recent booking fell within
 * the report's date range and who STILL have no future booking as of when
 * the report was run. Catches the case the Cancellations Report structurally
 * can't: a client who attended a real appointment (no cancellation involved
 * at all — e.g. one provider handing a client to another, who then never
 * books again) and simply never comes back. There's no cancellation note to
 * exclude pre-employment/corporate-screening, gym supervision, or non-Active
 * cases the way isCancellationExcludedFromStats does, so this filters
 * directly on Case (same CORPORATE_SCREENING_PATTERN and
 * GYM_SUPERVISION_PATTERN) and Case Status (only "Active" — a properly
 * discharged/closed case having no future booking is the expected,
 * intentional outcome, not something to flag). Gym supervision especially
 * needs this: those sessions book under the supervising coach's own
 * provider name, and being a recurring class rather than a clinical
 * progression, a supervision client structurally never has a clinical
 * "future booking" on file — exactly what this report flags, for every
 * coach, every week, with nothing to actually follow up on (confirmed
 * against Tayla Cattanach's real Unretained list surfacing her gym
 * supervision cases this way).
 */
export interface LastAttendancesReportResult {
  rows: {
    client: string;
    provider: string | null;
    lastBookingDate: string | null;
    bookingType: string | null;
    caseName: string | null;
    caseStatus: string | null;
  }[];
}

export function parseLastAttendancesReport(text: string): LastAttendancesReportResult {
  const rows = parseCsvRows(text);
  const section = extractSection(rows, "Details");
  if (!section) return { rows: [] };

  const result: LastAttendancesReportResult["rows"] = [];
  for (const row of section.rows) {
    const r = rowToRecord(section.header, row);
    const client = r["Client"];
    if (!client) continue;
    const caseName = r["Case"] ?? null;
    const caseStatus = (r["Case Status"] ?? "").trim();
    if (caseStatus.toLowerCase() !== "active") continue;
    if (CORPORATE_SCREENING_PATTERN.test(caseName ?? "")) continue;
    if (GYM_SUPERVISION_PATTERN.test(caseName ?? "")) continue;

    // "Last Booking" reads "24/08/2026 - 15 days ago" — only the date part
    // before " - " is a real date field; the "days ago" is relative to
    // whenever the report was run, not useful to store.
    const datePart = (r["Last Booking"] ?? "").split(" - ")[0];
    result.push({
      client,
      provider: r["Provider"] || null,
      lastBookingDate: toIsoDate(parseNookalDate(datePart)),
      bookingType: r["Booking Type"] || null,
      caseName,
      caseStatus: r["Case Status"] ?? null,
    });
  }
  return { rows: result };
}

// Corporate Pre-Employment screening visits (Village Road Show, Top Golf,
// 360 Occupational Health, etc.) show up as "New Client: Yes" in Nookal like
// any other new client, but they're one-off screenings, not a real new
// patient booking. Excluded from every individual provider's "# New
// Clients" figure (confirmed against two providers' real weekly numbers,
// both matched exactly once excluded) and, per the director's decision on
// 2026-08-26, from the clinic-wide total as well — the clinic-wide figure
// now reflects real new patients only, not the historical "Total new
// clients incl Pre Employments" sheet convention. "Occupational Health"
// added alongside "pre-employment" — same population, but 360 Occupational
// Health's own Case name ("Occupational Health Assessment") doesn't
// literally say "pre-employment" (real case: Dean Walker / Beau Guyler,
// Oct 2026, counted toward his NPBR until this was added).
const PRE_EMPLOYMENT_PATTERN = /pre[\s-]?employment|occupational health/i;

// "Bookings" cells read like "2 Complete / 7 Total" — the second number is
// this client's total recommended/scheduled appointment count, the input to
// New Patient Booking Rate (see ClientsAndCasesReportResult.npbrRecommendationsTotal).
const BOOKINGS_TOTAL_PATTERN = /\/\s*(\d+)\s*Total/i;

/**
 * Clients and Cases Report — new client / new case counts per provider.
 *
 * `npbrExcludeKeywordsByProvider` lets a specific provider's NPBR figure
 * exclude a category of new client — e.g. Nick Baxter's generic NPBR
 * shouldn't include vestibular referrals, which have a different
 * booking-recommendation pattern (see providers.targets.npbr_exclude_keyword).
 * This ONLY scopes NPBR (newClientsForNpbr/npbrRecommendationsTotal) — unlike
 * Pre-Employment, which is excluded everywhere, a keyword-matched client is
 * still a real new patient and counts toward newClientsExclPreEmployment.
 * These two exclusions used to be the same flag, which meant Nick's
 * vestibular referrals were silently dropped from his new-patient count too
 * — fixed by checking them separately.
 */
export function parseClientsAndCasesReport(
  text: string,
  npbrExcludeKeywordsByProvider: Record<string, RegExp> = {}
): ClientsAndCasesReportResult {
  const rows = parseCsvRows(text);
  const section = extractSection(rows, "Details");
  const byProvider: ClientsAndCasesReportResult["byProvider"] = {};
  if (!section) return { byProvider };

  for (const row of section.rows) {
    const r = rowToRecord(section.header, row);
    const provider = r["Provider"];
    if (!provider) continue;
    if (!byProvider[provider]) {
      byProvider[provider] = {
        newClients: 0,
        newClientsExclPreEmployment: 0,
        newClientsForNpbr: 0,
        newCases: 0,
        npbrRecommendationsTotal: 0,
        newClientNames: [],
      };
    }
    if (r["New Client"]?.toLowerCase() === "yes") {
      byProvider[provider].newClients += 1;
      const caseName = r["Case"] ?? "";
      const excludedFromNew = PRE_EMPLOYMENT_PATTERN.test(caseName);
      const excludePattern = npbrExcludeKeywordsByProvider[provider];
      const excludedFromNpbr = excludedFromNew || (excludePattern && excludePattern.test(caseName));
      if (!excludedFromNew) {
        byProvider[provider].newClientsExclPreEmployment += 1;
        if (r["Client"]) byProvider[provider].newClientNames.push(r["Client"]);
      }
      if (!excludedFromNpbr) {
        byProvider[provider].newClientsForNpbr += 1;
        const bookingsMatch = BOOKINGS_TOTAL_PATTERN.exec(r["Bookings"] ?? "");
        if (bookingsMatch) byProvider[provider].npbrRecommendationsTotal += Number(bookingsMatch[1]);
      }
    }
    if (r["New Case"]?.toLowerCase() === "yes") byProvider[provider].newCases += 1;
  }
  return { byProvider };
}

/**
 * Providers and Practice Report — three stacked tables. We only pull
 * fields with an unambiguous, Nookal-documented meaning (Completed
 * Consults, Unique Clients, Client/Case Visit Average, Forward Booking
 * "Booking Average", Total Sales). We deliberately do NOT attempt to
 * derive the Business Performance Report's BPC/NCVA/UCVA/AVV/TPR/UR/$/h/
 * ARR/CRR columns — their formulas aren't documented in the export and
 * guessing would risk silently wrong KPIs.
 */
export function parseProvidersAndPracticeReport(text: string): ProvidersAndPracticeReportResult {
  const rows = parseCsvRows(text);
  const byProvider: ProvidersAndPracticeReportResult["byProvider"] = {};

  const ensure = (provider: string) => {
    if (!byProvider[provider]) {
      byProvider[provider] = {
        services: null,
        completedConsults: null,
        uniqueClients: null,
        newPatients: null,
        cva: null,
        caseVA: null,
        forwardBookingAverage: null,
        totalSales: null,
      };
    }
    return byProvider[provider];
  };

  const financial = extractSection(rows, "Financial Stats");
  if (financial) {
    // Quirk: Nookal's export includes a "Redemptions" header in this table
    // but omits that value from every data row (only the Total row keeps
    // full alignment), shifting later columns left by one. "Total Sales"
    // is always the last cell, so read positionally from the end rather
    // than by header name for this one field.
    for (const row of financial.rows) {
      const provider = row[0]?.trim();
      if (!provider) continue;
      ensure(provider).totalSales = parseNumber(row[row.length - 1]);
    }
  }

  const providerStats = extractSection(rows, "Provider Stats");
  if (providerStats) {
    for (const row of providerStats.rows) {
      const r = rowToRecord(providerStats.header, row);
      const provider = r["Provider"];
      if (!provider) continue;
      const entry = ensure(provider);
      entry.services = parseNumber(r["Services"]);
      entry.completedConsults = parseNumber(r["Completed Consults"]);
      // Nookal renamed "Unique Clients"/"Client Visit Average" to "Unique
      // Patients"/"Patient Visit Average" at some point (same rename pattern
      // as "Client"->"Patient" elsewhere) — accept either, confirmed against
      // a real 31/08/2026 export using only the new names.
      entry.uniqueClients = parseNumber(r["Unique Patients"] ?? r["Unique Clients"]);
      entry.newPatients = parseNumber(r["New Patients"] ?? r["New Clients"]);
      entry.cva = parseNumber(r["Patient Visit Average"] ?? r["Client Visit Average"]);
      entry.caseVA = parseNumber(r["Case Visit Average"]);
    }
  }

  const forwardBooking = extractSection(rows, "Forward Booking Averages");
  if (forwardBooking) {
    for (const row of forwardBooking.rows) {
      const r = rowToRecord(forwardBooking.header, row);
      const provider = r["Provider"];
      if (!provider) continue;
      ensure(provider).forwardBookingAverage = parseNumber(r["Booking Average"]);
    }
  }

  return { byProvider };
}

/**
 * Business Performance Report — single "Details" table, one row per
 * provider: Provider, BPC, LTVC, NCVA, UCVA, AVV, TPR, UR, $/h, ARR, CRR.
 * We only read NCVA/UCVA/TPR (the KPI Scorecard's UCVA/NCVA/TPR row) —
 * BPC/LTVC/AVV/UR/$/h/ARR/CRR aren't tracked anywhere yet. Nookal's own
 * payer-exclusion filter (Village/Top Golf/Move OT, excl Pre Employments)
 * is applied when the report is generated in Nookal itself, based on the
 * Parameters section's Payers list — nothing further to exclude here.
 *
 * Nookal has since renamed these columns to NPVA/UPVA (New/Unique PATIENT
 * Visit Average) in its own live report view, same Client->Patient rename
 * pattern as "Unique Clients"->"Unique Patients" elsewhere — accept either,
 * so a fresh export under the new names doesn't silently come back empty.
 */
export function parseBusinessPerformanceReport(text: string): BusinessPerformanceReportResult {
  const rows = parseCsvRows(text);
  const byProvider: BusinessPerformanceReportResult["byProvider"] = {};

  const section = extractSection(rows, "Details");
  if (!section) return { byProvider };

  for (const row of section.rows) {
    const r = rowToRecord(section.header, row);
    const provider = r["Provider"];
    if (!provider) continue;
    byProvider[provider] = {
      ncva: parseNumber(r["NCVA"] ?? r["NPVA"]),
      ucva: parseNumber(r["UCVA"] ?? r["UPVA"]),
      tpr: parseNumber(r["TPR"]),
    };
  }

  return { byProvider };
}

// The Aged Debtors report's "Client" column is actually a payer name (the
// report groups by payer, not by individual client) — "[Private]" is
// Nookal's own bracketed label for that bucket, which needs stripping
// before categorizePayer() (which matches on the exact string "private").
const PRIVATE_BUCKET_PATTERN = /^\[private\]$/i;

/**
 * Aged Debtors Report — see AgedDebtorsReportResult for what this can and
 * can't derive. WorkCover-categorized AND every payer categorizePayer()
 * can't place (falls to "other") both fold into 3rd Party — the schema's 4
 * buckets (Private/NDIS/3rd Party/Medicare-DVA) are meant to cover every
 * payer between them, so "everyone who isn't Private/Medicare/DVA/NDIS" is
 * 3rd Party by construction, not a special case.
 */
export function parseAgedDebtorsReport(text: string): AgedDebtorsReportResult {
  const rows = parseCsvRows(text);
  const totalRow = extractSectionTotalRow(rows, "Details");
  const adTotal = totalRow ? parseNumber(totalRow[totalRow.length - 1]) : null;

  const section = extractSection(rows, "Details");
  if (!section) return { adTotalPrivate: null, adNdis: null, ad3rdParty6190: null, ad3rdParty90: null, adMedicareDva31: null, adTotal };

  let adTotalPrivate = 0;
  let adNdis = 0;
  let ad3rdParty6190 = 0;
  let ad3rdParty90 = 0;
  let adMedicareDva31 = 0;
  let sawPrivate = false;
  let sawNdis = false;
  let saw3rdParty = false;
  let sawMedicareDva = false;

  for (const row of section.rows) {
    const r = rowToRecord(section.header, row);
    const client = (r["Client"] ?? "").trim();
    if (!client) continue;

    const amount = parseNumber(r["Amount"]) ?? 0;
    const d3160 = parseNumber(r["31 - 60 Days"]) ?? 0;
    const d6190 = parseNumber(r["61 - 90 Days"]) ?? 0;
    const d90 = parseNumber(r["> 90 Days"]) ?? 0;

    const normalized = PRIVATE_BUCKET_PATTERN.test(client) ? "Private" : client;
    const category = categorizePayer(normalized);

    if (category === "private") {
      adTotalPrivate += amount;
      sawPrivate = true;
    } else if (category === "dva" || category === "medicare") {
      adMedicareDva31 += d3160 + d6190 + d90;
      sawMedicareDva = true;
    } else if (category === "ndis") {
      adNdis += amount;
      sawNdis = true;
    } else {
      ad3rdParty6190 += d6190;
      ad3rdParty90 += d90;
      saw3rdParty = true;
    }
  }

  return {
    adTotalPrivate: sawPrivate ? adTotalPrivate : null,
    adNdis: sawNdis ? adNdis : null,
    ad3rdParty6190: saw3rdParty ? ad3rdParty6190 : null,
    ad3rdParty90: saw3rdParty ? ad3rdParty90 : null,
    adMedicareDva31: sawMedicareDva ? adMedicareDva31 : null,
    adTotal,
  };
}

export interface OnlineBookingsReportResult {
  /** Every Details row, any service, any status — raw booking volume for the week. */
  allBookingsTotal: number;
  /** Of those, how many carried device/OS/browser metadata (booked through Nookal's own online widget). */
  allBookingsOnline: number;
  /** Distinct clients with an "Initial" service this week — the new-client-only denominator. */
  newClientBookingsTotal: number;
  /** Of those, how many booked online. */
  newClientBookingsOnline: number;
}

/**
 * Online Bookings Report — despite the name, its Details section lists
 * EVERY appointment in the date range (any channel), with device/OS/
 * browser columns populated only when the client actually booked it
 * through Nookal's own online widget; a phone/in-person/admin-entered
 * appointment has those columns blank. Confirmed against a real export:
 * Pre-Employment screenings (admin-booked, never "Initial") show up with
 * no device info at all, sitting right alongside real online-booked
 * clients in the same Details section.
 *
 * Structurally unlike every other report this file parses: Nookal appends
 * the device/OS/browser triple (when present) BEFORE Client ID, so a row's
 * total column count varies by booking channel instead of being
 * fixed-width — rowToRecord's header-by-index mapping would silently read
 * "Apple iPhone" as the Client ID on an online-booked row. Client ID is
 * always the row's last cell regardless of length, so detection works off
 * raw row arrays instead: anything between index 6 (Status) and the last
 * cell that isn't blank means device metadata is present, i.e. booked
 * online.
 *
 * "Initial" in the Service name is the new-client SIGNAL (e.g. "Private
 * Initial 60 min 500", "MASSAGE Initial 90 min 105") — this also naturally
 * excludes Pre-Employment screenings without any extra filtering, since
 * none of their Service names contain the word "Initial". HotDoc
 * Placeholder rows need explicit filtering though — confirmed against a
 * real export, one showed up with "Private Initial 60 min 500" as its own
 * Service, which would otherwise count a client who was never real toward
 * the new-client denominator.
 *
 * But "Initial" alone is only a proxy, not proof: an existing client
 * starting a fresh referral/funding episode (e.g. a new Medicare EPC
 * referral) can get an "Initial" service too, despite having a long
 * history here already — confirmed against a real export (Anthony Dolkens,
 * "TL EPC Initial 60 min 10960", an existing client, wrongly counted as a
 * new-client booking by the old "Initial"-only heuristic). So "Initial" is
 * only used as a FALLBACK now, when the real new-client list isn't
 * available yet. When `knownNewClientNames` IS given — the real new-client
 * list the Clients & Cases Report already produces
 * (provider_weekly.metrics.new_patient_names, name-matched, same caveat as
 * every other name cross-reference in this app) — newClientBookingsTotal is
 * just that list's size, and newClientBookingsOnline counts how many of
 * THOSE specific clients have at least one online-booked row here, service
 * name irrelevant. This guarantees Online + Phone/In-Person always sums to
 * the real new-patient total the rest of the app already shows (the
 * director's own expectation) — "Initial" string-matching alone could never
 * promise that, since it's measuring a different, narrower population.
 *
 * All statuses count (Completed, Cancelled, Pending) — this tracks booking
 * CHANNEL/behaviour (how the client chose to book), not whether the visit
 * ultimately happened, same reasoning as the Summary section's own "Total"
 * column (Cancellations + DNA + Completed + Pending).
 */
export function parseOnlineBookingsReport(text: string, knownNewClientNames?: Set<string>): OnlineBookingsReportResult {
  const rows = parseCsvRows(text);
  const section = extractSection(rows, "Details");
  const empty: OnlineBookingsReportResult = { allBookingsTotal: 0, allBookingsOnline: 0, newClientBookingsTotal: 0, newClientBookingsOnline: 0 };
  if (!section) return empty;

  const confirmedList = knownNewClientNames && knownNewClientNames.size > 0 ? knownNewClientNames : null;

  let allBookingsTotal = 0;
  let allBookingsOnline = 0;
  const initialClientsSeen = new Set<string>();
  const initialClientsOnlineSeen = new Set<string>();
  const confirmedClientsOnlineSeen = new Set<string>();

  for (const row of section.rows) {
    if (row.length < 8) continue;
    const client = (row[3] ?? "").trim();
    const service = (row[4] ?? "").trim();
    if (!client || !service) continue;
    // Not a real person — HotDoc's own online booking widget can leave
    // behind a placeholder appointment/client record before it's matched to
    // a real one (same exclusion every other report in this file applies).
    // Confirmed against a real export: a "HotDoc Placeholder" row can carry
    // "Private Initial..." as its Service, which would otherwise inflate
    // the new-client denominator by one client who was never actually new.
    if (HOTDOC_PLACEHOLDER_PATTERN.test(client)) continue;

    const deviceCells = row.slice(7, row.length - 1);
    const bookedOnline = deviceCells.some((c) => (c ?? "").trim().length > 0);

    allBookingsTotal += 1;
    if (bookedOnline) allBookingsOnline += 1;

    if (/initial/i.test(service)) {
      initialClientsSeen.add(client);
      if (bookedOnline) initialClientsOnlineSeen.add(client);
    }
    if (confirmedList?.has(client) && bookedOnline) confirmedClientsOnlineSeen.add(client);
  }

  if (confirmedList) {
    return {
      allBookingsTotal,
      allBookingsOnline,
      newClientBookingsTotal: confirmedList.size,
      newClientBookingsOnline: confirmedClientsOnlineSeen.size,
    };
  }

  return {
    allBookingsTotal,
    allBookingsOnline,
    newClientBookingsTotal: initialClientsSeen.size,
    newClientBookingsOnline: initialClientsOnlineSeen.size,
  };
}
