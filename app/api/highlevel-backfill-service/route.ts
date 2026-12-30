import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchServiceByContactId } from "@/lib/highlevel/sync";
import { fetchSurveys, fetchSurveySubmissionsSince, highlevelLocationId } from "@/lib/highlevel/client";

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
  const serviceByContactId = await fetchServiceByContactId(locationId, "2023-01-01", 200);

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
  let diagnostics: Record<string, unknown> | undefined;
  if (debug) {
    const surveys = await fetchSurveys(locationId);
    const rawSubmissions = await fetchSurveySubmissionsSince(locationId, "2023-01-01", 200);
    diagnostics = {
      candidateContactIds: candidates.map((c) => c.highlevel_lead_id),
      surveyCount: surveys.length,
      rawSubmissionCount: rawSubmissions.length,
      sampleSubmissions: rawSubmissions.slice(0, 5),
      serviceMapKeys: [...serviceByContactId.keys()],
    };
  }

  return NextResponse.json({ candidates: candidates.length, matched: serviceByContactId.size, updated, diagnostics });
}
