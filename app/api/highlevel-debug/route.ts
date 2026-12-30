import { NextRequest, NextResponse } from "next/server";

/**
 * TEMPORARY — not wired into any page or nav. Dumps raw GoHighLevel
 * contact JSON (including custom fields) and the location's custom-field
 * definitions, so we can see whether/where "what service did this lead
 * enquire about" actually lives before deciding how to pull it into the
 * Referral Tracker. Delete this file once that's answered.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.HIGHLEVEL_SYNC_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const token = process.env.HIGHLEVEL_API_TOKEN;
  const locationId = process.env.HIGHLEVEL_LOCATION_ID;
  if (!token || !locationId) return NextResponse.json({ error: "Missing env vars" }, { status: 500 });

  const headers = { Authorization: `Bearer ${token}`, Version: "2021-07-28", Accept: "application/json" };

  const contactsRes = await fetch(
    `https://services.leadconnectorhq.com/contacts/?locationId=${locationId}&limit=5`,
    { headers, cache: "no-store" }
  );
  const contacts = await contactsRes.json();

  const fieldsRes = await fetch(
    `https://services.leadconnectorhq.com/locations/${locationId}/customFields`,
    { headers, cache: "no-store" }
  );
  const customFields = fieldsRes.ok ? await fieldsRes.json() : { error: await fieldsRes.text(), status: fieldsRes.status };

  const submissionsRes = await fetch(
    `https://services.leadconnectorhq.com/forms/submissions?locationId=${locationId}&limit=5`,
    { headers: { ...headers, Version: "2021-07-28" }, cache: "no-store" }
  );
  const formSubmissions = submissionsRes.ok
    ? await submissionsRes.json()
    : { error: await submissionsRes.text(), status: submissionsRes.status };

  const formsRes = await fetch(`https://services.leadconnectorhq.com/forms/?locationId=${locationId}&limit=20`, {
    headers: { ...headers, Version: "2021-07-28" },
    cache: "no-store",
  });
  const forms = formsRes.ok ? await formsRes.json() : { error: await formsRes.text(), status: formsRes.status };

  return NextResponse.json({ contacts, customFields, formSubmissions, forms });
}
