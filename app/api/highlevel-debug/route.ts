import { NextRequest, NextResponse } from "next/server";

/** TEMPORARY — checking whether the forms.readonly scope just added to the
 * Private Integration took effect on the existing token, or whether
 * GoHighLevel issued a new token that needs to replace HIGHLEVEL_API_TOKEN
 * in Vercel. Delete this file once that's answered. */
export async function GET(request: NextRequest) {
  const secret = process.env.HIGHLEVEL_SYNC_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const token = process.env.HIGHLEVEL_API_TOKEN;
  const locationId = process.env.HIGHLEVEL_LOCATION_ID;
  if (!token || !locationId) return NextResponse.json({ error: "Missing env vars" }, { status: 500 });

  const headers = { Authorization: `Bearer ${token}`, Version: "2021-07-28", Accept: "application/json" };

  const formsRes = await fetch(`https://services.leadconnectorhq.com/forms/?locationId=${locationId}&limit=20`, {
    headers,
    cache: "no-store",
  });
  const forms = formsRes.ok ? await formsRes.json() : { error: await formsRes.text(), status: formsRes.status };

  const submissionsRes = await fetch(
    `https://services.leadconnectorhq.com/forms/submissions?locationId=${locationId}&limit=5`,
    { headers, cache: "no-store" }
  );
  const formSubmissions = submissionsRes.ok
    ? await submissionsRes.json()
    : { error: await submissionsRes.text(), status: submissionsRes.status };

  return NextResponse.json({ forms, formSubmissions });
}
