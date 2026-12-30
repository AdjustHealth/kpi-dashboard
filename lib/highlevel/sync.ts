import "server-only";
import { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchContactsPage,
  fetchFacebookCampaignStats,
  fetchGoogleCampaignStats,
  fetchSurveys,
  fetchSurveySubmissionsSince,
  highlevelLocationId,
} from "./client";
import { normalizePhone } from "./phone";
import { surveyNameToService } from "./survey";
import { HighLevelContact } from "./types";

function firstAttribution(contact: HighLevelContact) {
  const attributions = contact.attributions ?? [];
  return attributions.find((a) => a.isFirst) ?? attributions[0] ?? null;
}

interface LeadRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  phone_normalized: string | null;
  lead_type: string | null;
  source: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  date_added: string;
}

function toLeadRow(contact: HighLevelContact): LeadRow {
  const attribution = firstAttribution(contact);
  return {
    id: contact.id,
    first_name: contact.firstName ?? null,
    last_name: contact.lastName ?? null,
    email: contact.email ?? null,
    phone: contact.phone ?? null,
    phone_normalized: normalizePhone(contact.phone),
    lead_type: contact.type ?? null,
    source: contact.source ?? null,
    utm_source: attribution?.utmSource ?? null,
    utm_medium: attribution?.utmMedium ?? null,
    utm_campaign: attribution?.utmCampaign ?? null,
    utm_content: attribution?.utmContent ?? null,
    utm_term: attribution?.utmTerm ?? null,
    date_added: contact.dateAdded,
  };
}

interface ReferralRow {
  highlevel_lead_id: string;
  category: "ad_lead";
  platform: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  phone_normalized: string | null;
  referral_date: string;
  service: string | null;
}

/**
 * One Referral Tracker row per GoHighLevel lead (see migration
 * 0084_referral_tracker.sql) — inserted with ignoreDuplicates so a re-sync
 * never touches a row again once it exists, leaving admin's own follow-up
 * edits (outcome, call dates, notes...) alone forever after creation.
 */
function toReferralRow(contact: HighLevelContact, service: string | null): ReferralRow {
  const attribution = firstAttribution(contact);
  return {
    highlevel_lead_id: contact.id,
    category: "ad_lead",
    platform: attribution?.utmSource ?? null,
    first_name: contact.firstName ?? null,
    last_name: contact.lastName ?? null,
    phone: contact.phone ?? null,
    phone_normalized: normalizePhone(contact.phone),
    referral_date: contact.dateAdded.slice(0, 10),
    service,
  };
}

/**
 * Maps each contact who submitted an ad-campaign survey in the sync window
 * to the service that survey advertises, so ad_lead referral rows can get
 * `service` populated automatically instead of admin typing it in for every
 * single lead. Service enrichment is a nice-to-have on top of the lead
 * sync itself — any failure here (e.g. the forms/surveys scope isn't
 * granted) is swallowed so it never breaks the actual lead/referral sync.
 */
export async function fetchServiceByContactId(locationId: string, sinceDate: string, maxPages = 10): Promise<Map<string, string>> {
  try {
    const [surveys, submissions] = await Promise.all([
      fetchSurveys(locationId),
      fetchSurveySubmissionsSince(locationId, sinceDate, maxPages),
    ]);
    const serviceBySurveyId = new Map(surveys.map((s) => [s.id, surveyNameToService(s.name)]));
    const sorted = [...submissions].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const result = new Map<string, string>();
    for (const sub of sorted) {
      if (result.has(sub.contactId)) continue; // newest submission per contact wins
      const service = serviceBySurveyId.get(sub.surveyId);
      if (service) result.set(sub.contactId, service);
    }
    return result;
  } catch (e) {
    console.error("GoHighLevel survey service lookup failed, continuing without it:", e);
    return new Map();
  }
}

/**
 * GoHighLevel also syncs in a "contact" for someone who merely commented on
 * or was tagged in a social post (source: null, attribution medium
 * "instagram"/"facebook"/"other"), or who subscribed to the email list
 * (source: "Adjust Email Subscriber Form") — neither is an actual
 * enquiry, confirmed live by comparing a full contacts dump against the
 * admin team's "only include the leads" feedback. Every genuine paid-ad
 * enquiry's source exactly matches one of this location's GoHighLevel
 * Survey names (one survey per ad campaign/landing page) — same surveys
 * list fetchServiceByContactId already pulls, so reuse that single-page
 * call rather than a second one.
 *
 * Returns null (rather than an empty set) on failure so callers can fail
 * open — treating every lead as real rather than silently creating zero
 * referral rows if GoHighLevel's API has a bad moment.
 */
async function fetchKnownAdSurveyNames(locationId: string): Promise<Set<string> | null> {
  try {
    const surveys = await fetchSurveys(locationId);
    return new Set(surveys.map((s) => s.name));
  } catch (e) {
    console.error("GoHighLevel survey name lookup failed, treating every lead as a real ad lead:", e);
    return null;
  }
}

export interface SyncLeadsResult {
  fetched: number;
  upserted: number;
}

/**
 * Pages back through GoHighLevel's contacts (newest first) and upserts
 * every one added on or after `sinceDate` (ISO date or datetime) into
 * highlevel_leads, stopping as soon as a page's contacts fall before that
 * date rather than walking the whole contact list every run — safe to call
 * with a `sinceDate` well before the last sync (a re-run just upserts the
 * same rows again) so a missed/failed run doesn't lose anything.
 */
export async function syncLeadsSince(supabase: SupabaseClient, sinceDate: string): Promise<SyncLeadsResult> {
  const locationId = highlevelLocationId();
  const since = new Date(sinceDate).getTime();
  const serviceByContactId = await fetchServiceByContactId(locationId, sinceDate);
  const knownAdSurveyNames = await fetchKnownAdSurveyNames(locationId);
  let fetched = 0;
  let upserted = 0;
  let cursor: { startAfter?: number; startAfterId?: string } = {};

  for (;;) {
    const page = await fetchContactsPage(locationId, { ...cursor, limit: 100 });
    if (page.contacts.length === 0) break;
    fetched += page.contacts.length;

    const inWindow = page.contacts.filter((c) => new Date(c.dateAdded).getTime() >= since);
    if (inWindow.length > 0) {
      const rows = inWindow.map(toLeadRow);
      const { error } = await supabase.from("highlevel_leads").upsert(rows, { onConflict: "id" });
      if (error) throw new Error(`Failed to upsert highlevel_leads: ${error.message}`);
      upserted += rows.length;

      const realAdLeads = knownAdSurveyNames ? inWindow.filter((c) => c.source && knownAdSurveyNames.has(c.source)) : inWindow;
      if (realAdLeads.length > 0) {
        const referralRows = realAdLeads.map((c) => toReferralRow(c, serviceByContactId.get(c.id) ?? null));
        const { error: referralError } = await supabase
          .from("referrals")
          .upsert(referralRows, { onConflict: "highlevel_lead_id", ignoreDuplicates: true });
        if (referralError) throw new Error(`Failed to create referrals rows: ${referralError.message}`);
      }
    }

    const oldestOnPage = page.contacts[page.contacts.length - 1];
    if (new Date(oldestOnPage.dateAdded).getTime() < since) break;
    if (!page.meta.startAfter || !page.meta.startAfterId) break;
    cursor = { startAfter: page.meta.startAfter, startAfterId: page.meta.startAfterId };
  }

  return { fetched, upserted };
}

export interface SyncAdStatsResult {
  meta: number;
  google: number;
}

/**
 * Pulls both platforms' per-campaign totals for exactly one week
 * (startDate through endDate inclusive, expected to be a Sun-Sat pair — see
 * lib/week.ts) and upserts them into highlevel_ad_stats keyed by week_ending.
 * Called once per week the Marketing page needs, not on a rolling daily
 * basis — GoHighLevel's campaign-list endpoint only returns range totals,
 * so re-running this for an already-synced week simply overwrites that
 * week's rows with GoHighLevel's current numbers (campaigns can still
 * accrue delayed conversions/attribution after the week ends).
 */
export async function syncAdStatsForWeek(supabase: SupabaseClient, startDate: string, endDate: string, weekEnding: string): Promise<SyncAdStatsResult> {
  const locationId = highlevelLocationId();
  const [metaStats, googleStats] = await Promise.all([
    fetchFacebookCampaignStats(locationId, startDate, endDate).catch((e) => {
      throw new Error(`Facebook ad stats sync failed: ${e instanceof Error ? e.message : String(e)}`);
    }),
    fetchGoogleCampaignStats(locationId, startDate, endDate).catch((e) => {
      throw new Error(`Google ad stats sync failed: ${e instanceof Error ? e.message : String(e)}`);
    }),
  ]);

  const rows = [...metaStats, ...googleStats].map((s) => ({
    platform: s.platform,
    account_id: s.accountId,
    campaign_id: s.campaignId,
    campaign_name: s.campaignName,
    week_ending: weekEnding,
    impressions: s.impressions,
    clicks: s.clicks,
    spend: s.spend,
    conversions: s.conversions,
    currency: s.currency,
  }));

  if (rows.length > 0) {
    const { error } = await supabase.from("highlevel_ad_stats").upsert(rows, { onConflict: "platform,account_id,campaign_id,week_ending" });
    if (error) throw new Error(`Failed to upsert highlevel_ad_stats: ${error.message}`);
  }

  return { meta: metaStats.length, google: googleStats.length };
}
