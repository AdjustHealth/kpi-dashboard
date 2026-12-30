import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { HighLevelApiError, fetchSurveys, fetchSurveySubmissionsSince, highlevelLocationId } from "@/lib/highlevel/client";
import { surveyNameToService } from "@/lib/highlevel/survey";

export const maxDuration = 60;

/** ONE-OFF — fills Service on ad_lead referral rows created before
 * surveys-based auto-population existed. Looks back across every survey
 * submission on file (200 pages is far more than this clinic's whole
 * ad-lead history), matches it to existing referral rows by
 * highlevel_lead_id, and updates only the ones that are still blank.
 * Delete this route once it's been run. */
export async function POST(request: NextRequest) {
  const secret = process.env.HIGHLEVEL_SYNC_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data: candidates, error } = await supabase
    .from("referrals")
    .select("id, highlevel_lead_id")
    .eq("category", "ad_lead")
    .is("service", null)
    .not("highlevel_lead_id", "is", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!candidates || candidates.length === 0) {
    return NextResponse.json({ candidates: 0, matched: 0, updated: 0 });
  }

  const locationId = highlevelLocationId();
  let surveys, rawSubmissions;
  try {
    [surveys, rawSubmissions] = await Promise.all([
      fetchSurveys(locationId),
      fetchSurveySubmissionsSince(locationId, "2023-01-01", 200),
    ]);
  } catch (e) {
    return NextResponse.json(
      {
        error: "Survey fetch failed",
        detail: e instanceof Error ? e.message : String(e),
        body: e instanceof HighLevelApiError ? e.body : undefined,
      },
      { status: 500 }
    );
  }
  const serviceBySurveyId = new Map(surveys.map((s) => [s.id, surveyNameToService(s.name)]));
  const sorted = [...rawSubmissions].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const serviceByContactId = new Map<string, string>();
  for (const sub of sorted) {
    if (serviceByContactId.has(sub.contactId)) continue;
    const service = serviceBySurveyId.get(sub.surveyId);
    if (service) serviceByContactId.set(sub.contactId, service);
  }

  let updated = 0;
  for (const row of candidates) {
    const service = row.highlevel_lead_id ? serviceByContactId.get(row.highlevel_lead_id) : undefined;
    if (!service) continue;
    const { error: updateError } = await supabase.from("referrals").update({ service }).eq("id", row.id);
    if (!updateError) updated++;
  }

  // Diagnostics for the one-off run — remove along with the rest of this
  // route once the backfill is confirmed working.
  const debug = request.nextUrl.searchParams.get("debug");
  const diagnostics = debug
    ? {
        candidateContactIds: candidates.map((c) => c.highlevel_lead_id),
        surveyCount: surveys.length,
        rawSubmissionCount: rawSubmissions.length,
        sampleSubmissions: rawSubmissions.slice(0, 5),
        serviceMapKeys: [...serviceByContactId.keys()],
      }
    : undefined;

  return NextResponse.json({ candidates: candidates.length, matched: serviceByContactId.size, updated, diagnostics });
}
