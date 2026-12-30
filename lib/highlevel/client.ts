import "server-only";
import { AdCampaignStat, HighLevelContactsPage, HighLevelSurvey, HighLevelSurveySubmission } from "./types";

const HIGHLEVEL_API_BASE = "https://services.leadconnectorhq.com";

/** Contacts API uses GoHighLevel's older dated version scheme; the
 * ad-publishing endpoints use the newer "v3" scheme. Both confirmed
 * against real responses — GoHighLevel doesn't document per-endpoint
 * version requirements anywhere obvious, so this was found by testing. */
const CONTACTS_API_VERSION = "2021-07-28";
const AD_PUBLISHING_API_VERSION = "v3";

export class HighLevelApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: string
  ) {
    super(message);
    this.name = "HighLevelApiError";
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured — set it in the environment before syncing GoHighLevel data.`);
  return value;
}

async function highlevelFetch(path: string, params: Record<string, string>, version: string): Promise<unknown> {
  const token = requireEnv("HIGHLEVEL_API_TOKEN");
  const url = new URL(`${HIGHLEVEL_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Version: version,
      Accept: "application/json",
    },
    // GoHighLevel's reporting endpoints can take a few seconds for a full
    // campaign-list pull — never cache a sync call, each one is meant to
    // reflect GoHighLevel's current numbers at the moment it runs.
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) throw new HighLevelApiError(`GoHighLevel ${path} returned ${res.status}`, res.status, text);
  return text ? JSON.parse(text) : null;
}

export function highlevelLocationId(): string {
  return requireEnv("HIGHLEVEL_LOCATION_ID");
}

/** One page of contacts, newest dateAdded first (GoHighLevel's own default
 * order — confirmed, not documented) — fetchLeadsSince() in sync.ts relies
 * on this to stop paging once it reaches contacts older than the sync
 * window, instead of always walking the full contact list. */
export async function fetchContactsPage(
  locationId: string,
  opts: { limit?: number; startAfter?: number; startAfterId?: string } = {}
): Promise<HighLevelContactsPage> {
  const params: Record<string, string> = { locationId, limit: String(opts.limit ?? 100) };
  if (opts.startAfter !== undefined) params.startAfter = String(opts.startAfter);
  if (opts.startAfterId) params.startAfterId = opts.startAfterId;
  const data = (await highlevelFetch("/contacts/", params, CONTACTS_API_VERSION)) as HighLevelContactsPage;
  return data;
}

interface RawFacebookCampaignRow {
  campaignId?: string;
  fbCampaignId?: string;
  campaignName?: string;
  name?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  results?: { lead?: string };
}

/** Facebook's per-campaign reporting doesn't include an account id on each
 * row (confirmed) — this app fetches the account id separately from the
 * account-level reporting endpoint's `grouped[]` rows, over a fixed 90-day
 * lookback from `endDate` rather than the exact week being synced, so a
 * single slow week with zero account-level spend doesn't come back empty
 * and leave that week's rows with a null account_id (highlevel_ad_stats'
 * unique constraint can't dedupe on a null column, so a null here would
 * mean a re-sync inserts duplicate rows instead of updating). Still
 * possible to come back null for a genuinely new ad account with no spend
 * in 90 days — accepted as a rare, non-silent edge case rather than reason
 * to add more machinery here. */
async function fetchFacebookAccountId(locationId: string, endDate: string): Promise<string | null> {
  const lookbackStart = new Date(`${endDate}T00:00:00Z`);
  lookbackStart.setUTCDate(lookbackStart.getUTCDate() - 90);
  const data = (await highlevelFetch(
    "/ad-publishing/facebook/reporting",
    { locationId, fields: "spend", startDate: lookbackStart.toISOString().slice(0, 10), endDate, type: "AD_MANAGER", groupBy: "day" },
    AD_PUBLISHING_API_VERSION
  )) as { grouped?: { accountId?: string }[] };
  return data.grouped?.find((g) => g.accountId)?.accountId ?? null;
}

export async function fetchFacebookCampaignStats(locationId: string, startDate: string, endDate: string): Promise<AdCampaignStat[]> {
  const accountId = await fetchFacebookAccountId(locationId, endDate);
  const rows = (await highlevelFetch(
    "/ad-publishing/facebook/reporting/list",
    { locationId, listType: "campaigns", startDate, endDate, type: "AD_MANAGER" },
    AD_PUBLISHING_API_VERSION
  )) as RawFacebookCampaignRow[];

  return rows
    .map((r): AdCampaignStat | null => {
      const campaignId = r.campaignId ?? r.fbCampaignId;
      if (!campaignId) return null;
      return {
        platform: "meta",
        accountId,
        campaignId,
        campaignName: r.campaignName ?? r.name ?? null,
        impressions: toNumber(r.impressions),
        clicks: toNumber(r.clicks),
        spend: toNumber(r.spend),
        // Facebook's account-level reporting always reports a flat 0 for
        // conversions (a documented GoHighLevel placeholder, not real data,
        // confirmed against live traffic that clearly converted elsewhere in
        // the funnel) — results.lead is the one field in this endpoint that
        // actually reflects Meta's own lead count per campaign, so that's
        // what's stored as conversions for Facebook rows instead.
        conversions: toNumber(r.results?.lead),
        // Not returned by this endpoint — GoHighLevel shows currency only on
        // the Ad Manager connection screen, not in the reporting payload.
        currency: null,
      };
    })
    .filter((r): r is AdCampaignStat => r !== null);
}

interface RawGoogleCampaignRow {
  campaign?: { id?: string; name?: string; resourceName?: string };
  name?: string;
  metrics?: {
    clicks?: string | number;
    impressions?: string | number;
    costMicros?: string | number;
    conversions?: number;
  };
}

export async function fetchGoogleCampaignStats(locationId: string, startDate: string, endDate: string): Promise<AdCampaignStat[]> {
  const rows = (await highlevelFetch(
    "/ad-publishing/google/reporting/list",
    { locationId, listType: "campaigns", startDate, endDate, type: "AD_MANAGER" },
    AD_PUBLISHING_API_VERSION
  )) as RawGoogleCampaignRow[];

  return rows
    .map((r): AdCampaignStat | null => {
      const campaignId = r.campaign?.id;
      if (!campaignId) return null;
      // Google's own customer (ad account) id, embedded in the campaign's
      // resourceName ("customers/{id}/campaigns/{id}") — not returned as its
      // own field anywhere in this response, confirmed live.
      const accountId = r.campaign?.resourceName?.match(/^customers\/(\d+)\//)?.[1] ?? null;
      const costMicros = toNumber(r.metrics?.costMicros);
      return {
        platform: "google",
        accountId,
        campaignId,
        campaignName: r.campaign?.name ?? r.name ?? null,
        impressions: toNumber(r.metrics?.impressions),
        clicks: toNumber(r.metrics?.clicks),
        spend: costMicros === null ? null : costMicros / 1_000_000,
        conversions: r.metrics?.conversions ?? null,
        currency: null,
      };
    })
    .filter((r): r is AdCampaignStat => r !== null);
}

/** limit=20 confirmed working live; a higher limit (100) got a 422 back —
 * GoHighLevel doesn't document a max for this endpoint. This clinic has 15
 * surveys total (confirmed), so one page easily covers it for now. */
export async function fetchSurveys(locationId: string): Promise<HighLevelSurvey[]> {
  const data = (await highlevelFetch("/surveys/", { locationId, limit: "20" }, CONTACTS_API_VERSION)) as {
    surveys?: HighLevelSurvey[];
  };
  return data.surveys ?? [];
}

/** Pages through every survey submission in [sinceDate, now] — capped at
 * maxPages (default 10 pages / 1,000 submissions, far more than this
 * clinic's weekly ad-lead volume) as a sanity limit; a one-off historical
 * backfill can pass a much higher cap to cover its whole date range. */
export async function fetchSurveySubmissionsSince(locationId: string, sinceDate: string, maxPages = 10): Promise<HighLevelSurveySubmission[]> {
  const startAt = sinceDate.slice(0, 10);
  const endAt = new Date().toISOString().slice(0, 10);
  const submissions: HighLevelSurveySubmission[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = (await highlevelFetch(
      "/surveys/submissions",
      { locationId, startAt, endAt, limit: "100", page: String(page) },
      CONTACTS_API_VERSION
    )) as { submissions?: HighLevelSurveySubmission[]; meta?: { nextPage?: number | null } };
    submissions.push(...(data.submissions ?? []));
    if (!data.meta?.nextPage) break;
  }
  return submissions;
}

function toNumber(value: string | number | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}
