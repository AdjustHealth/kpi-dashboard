import { NextRequest, NextResponse } from "next/server";

/** TEMPORARY — figuring out what distinguishes a real ad lead from a
 * social-engagement "contact" (someone who merely commented on or was
 * tagged in a post) that GoHighLevel is also syncing in as a contact.
 * Delete this file once answered. */
export async function GET(request: NextRequest) {
  const secret = process.env.HIGHLEVEL_SYNC_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const token = process.env.HIGHLEVEL_API_TOKEN;
  const locationId = process.env.HIGHLEVEL_LOCATION_ID;
  if (!token || !locationId) return NextResponse.json({ error: "Missing env vars" }, { status: 500 });

  const headers = { Authorization: `Bearer ${token}`, Version: "2021-07-28", Accept: "application/json" };

  const res = await fetch(`https://services.leadconnectorhq.com/contacts/?locationId=${locationId}&limit=100`, {
    headers,
    cache: "no-store",
  });
  const data = res.ok ? await res.json() : { error: await res.text(), status: res.status };

  return NextResponse.json(data);
}
