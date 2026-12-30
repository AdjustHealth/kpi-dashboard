import { NextRequest, NextResponse } from "next/server";

/** TEMPORARY — chasing down where the actual "service of interest" survey
 * answer lives: GoHighLevel's Forms API only returned the plain email
 * subscriber form in the most recent submissions, not any ad-lead one.
 * Checking Surveys (a separate GHL feature/scope) and form submissions
 * filtered to specific known ad-lead contacts. Delete this file once
 * answered. */
export async function GET(request: NextRequest) {
  const secret = process.env.HIGHLEVEL_SYNC_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const token = process.env.HIGHLEVEL_API_TOKEN;
  const locationId = process.env.HIGHLEVEL_LOCATION_ID;
  if (!token || !locationId) return NextResponse.json({ error: "Missing env vars" }, { status: 500 });

  const headers = { Authorization: `Bearer ${token}`, Version: "2021-07-28", Accept: "application/json" };

  async function tryFetch(url: string) {
    const res = await fetch(url, { headers, cache: "no-store" });
    return res.ok ? await res.json() : { error: await res.text(), status: res.status };
  }

  const surveys = await tryFetch(`https://services.leadconnectorhq.com/surveys/?locationId=${locationId}&limit=20`);
  const surveySubmissions = await tryFetch(
    `https://services.leadconnectorhq.com/surveys/submissions?locationId=${locationId}&limit=5`
  );

  // Known ad-lead contacts from an earlier dump (synthetic-looking names,
  // Instagram/social-sourced attribution) — do they have ANY form submission at all?
  const knownAdLeadIds = ["6wWH1HFHhxYSgT7si2t6", "c3SrXhGlaJx0W6LRUX2z", "5krGRtxDvwHVcdeFD5fM"];
  const perContact = await Promise.all(
    knownAdLeadIds.map(async (contactId) => ({
      contactId,
      submissions: await tryFetch(
        `https://services.leadconnectorhq.com/forms/submissions?locationId=${locationId}&contactId=${contactId}&limit=5`
      ),
      contact: await tryFetch(`https://services.leadconnectorhq.com/contacts/${contactId}`),
    }))
  );

  return NextResponse.json({ surveys, surveySubmissions, perContact });
}
