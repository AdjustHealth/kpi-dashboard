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

  // Does surveys/submissions support a contactId filter (same as forms/submissions did)?
  const byContact = await tryFetch(
    `https://services.leadconnectorhq.com/surveys/submissions?locationId=${locationId}&contactId=u7V9PcWaHnXeRLQcd7Kg&limit=5`
  );

  // Does it support a date-range filter, for one bulk per-sync-window call
  // instead of one call per contact?
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
  const byDateRange = await tryFetch(
    `https://services.leadconnectorhq.com/surveys/submissions?locationId=${locationId}&startAt=${sevenDaysAgo.toISOString().slice(0, 10)}&endAt=${new Date().toISOString().slice(0, 10)}&limit=100`
  );

  return NextResponse.json({ byContact, byDateRange });
}
