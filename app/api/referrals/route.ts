import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/highlevel/phone";

/**
 * Adds a manually-entered referral (EPC/Medicare, Workcover, DVA, NDIS,
 * direct referral — anything GoHighLevel never sees). Ad-lead rows are
 * never created here — those come only from the sync job (see
 * lib/highlevel/sync.ts), one per GoHighLevel contact. Section-gated via
 * RLS (migration 0084_referral_tracker.sql), same trust level as
 * performance_reviews: anyone with the "referrals" grant can add one, not
 * director-only.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    firstName?: string;
    lastName?: string;
    phone?: string;
    service?: string;
    referralType?: string;
    referralDate?: string;
  };
  if (!body.referralDate) return NextResponse.json({ error: "referralDate is required" }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("referrals")
    .insert({
      category: "other_referral",
      first_name: body.firstName?.trim() || null,
      last_name: body.lastName?.trim() || null,
      phone: body.phone?.trim() || null,
      phone_normalized: normalizePhone(body.phone),
      service: body.service?.trim() || null,
      referral_type: body.referralType?.trim() || null,
      referral_date: body.referralDate,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
