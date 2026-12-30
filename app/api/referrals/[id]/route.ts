import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/highlevel/phone";

/** Edits a referral's follow-up fields (and, for a manually-entered
 * other_referral row, its identity fields too) — section-gated via RLS,
 * same as POST. ad_lead rows' identity fields (name/phone/platform) come
 * from GoHighLevel and the Referral Tracker page never offers to edit
 * them, but nothing here blocks it server-side — keeping one shared PATCH
 * shape simpler than two. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json()) as {
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
    service?: string | null;
    referralType?: string | null;
    referralDate?: string;
    outcome?: string;
    nookalCreatedDate?: string | null;
    phoneCallDate?: string | null;
    sms1Date?: string | null;
    followUpCallDate?: string | null;
    sms2Date?: string | null;
    notes?: string | null;
  };

  const patch: Record<string, unknown> = {};
  if (body.firstName !== undefined) patch.first_name = body.firstName;
  if (body.lastName !== undefined) patch.last_name = body.lastName;
  if (body.phone !== undefined) {
    patch.phone = body.phone;
    patch.phone_normalized = normalizePhone(body.phone);
  }
  if (body.service !== undefined) patch.service = body.service;
  if (body.referralType !== undefined) patch.referral_type = body.referralType;
  if (body.referralDate !== undefined) patch.referral_date = body.referralDate;
  if (body.outcome !== undefined) patch.outcome = body.outcome;
  if (body.nookalCreatedDate !== undefined) patch.nookal_created_date = body.nookalCreatedDate;
  if (body.phoneCallDate !== undefined) patch.phone_call_date = body.phoneCallDate;
  if (body.sms1Date !== undefined) patch.sms_1_date = body.sms1Date;
  if (body.followUpCallDate !== undefined) patch.follow_up_call_date = body.followUpCallDate;
  if (body.sms2Date !== undefined) patch.sms_2_date = body.sms2Date;
  if (body.notes !== undefined) patch.notes = body.notes;

  const supabase = await createClient();
  const { data, error } = await supabase.from("referrals").update(patch).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

/** Removes a referral row entirely — director-only via RLS. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { error } = await supabase.from("referrals").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: true });
}
