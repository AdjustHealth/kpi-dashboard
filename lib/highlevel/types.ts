/**
 * GoHighLevel API v2 shapes — deliberately narrow (only the fields this app
 * actually reads), not a full mirror of GoHighLevel's schema. Verified
 * against real live responses from the Adjust Health location during
 * initial setup (Dec 2026); re-check against
 * https://marketplace.gohighlevel.com/docs/ if a future sync starts
 * returning unexpected shapes — GoHighLevel's own docs don't publish field-
 * level detail for several of these endpoints, so "what the API actually
 * returned" was the only source of truth available while building this.
 */

export interface HighLevelAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  isFirst?: boolean;
}

export interface HighLevelContact {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  type?: string | null;
  source?: string | null;
  dateAdded: string;
  attributions?: HighLevelAttribution[];
}

export interface HighLevelContactsPage {
  contacts: HighLevelContact[];
  meta: {
    total: number;
    startAfter?: number;
    startAfterId?: string;
  };
}

/** A GoHighLevel Survey — every ad campaign's landing page is wired to its
 * own survey named after the service it advertises (e.g. "Google Ad 1-Step
 * Funnel | Youth Development"), confirmed live — this is how service gets
 * auto-populated on ad_lead referral rows, see surveyNameToService() in
 * sync.ts. */
export interface HighLevelSurvey {
  id: string;
  name: string;
}

export interface HighLevelSurveySubmission {
  contactId: string;
  surveyId: string;
  createdAt: string;
}

/** One platform's campaign totals for a single requested date range — this
 * app always requests exactly one week at a time (see lib/highlevel/sync.ts),
 * so each of these is really "this campaign's week". */
export interface AdCampaignStat {
  platform: "meta" | "google";
  accountId: string | null;
  campaignId: string;
  campaignName: string | null;
  impressions: number | null;
  clicks: number | null;
  spend: number | null;
  conversions: number | null;
  currency: string | null;
}
