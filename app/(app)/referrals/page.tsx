import { PageHeader } from "@/components/nav/PageHeader";
import { ReferralsBoard, ReferralRow } from "@/components/referrals/ReferralsBoard";
import { createClient } from "@/lib/supabase/server";
import { getAccessContext, requireSection } from "@/lib/auth/access";
import { toDateKey, todayInClinicTz } from "@/lib/week";

/**
 * Replaces the admin team's old "Referral Tracker" Google Sheet tab. Two
 * kinds of lead, deliberately kept visually separate per the director's
 * request (he wants GoHighLevel's own lead data left alone for his own
 * later Nookal-matching analysis, not mixed into this tracker's workflow):
 * ad_lead rows are auto-created by the GoHighLevel sync job
 * (lib/highlevel/sync.ts) and never hand-entered; other_referral rows
 * (EPC/Medicare, Workcover, DVA, NDIS, direct referrals) are added and
 * edited by hand here, same as the old sheet.
 */
export default async function ReferralsPage() {
  await requireSection("referrals");
  const { isDirector } = await getAccessContext();

  const supabase = await createClient();
  const { data } = await supabase.from("referrals").select("*").order("referral_date", { ascending: false });
  const rows = (data ?? []) as ReferralRow[];

  return (
    <>
      <PageHeader title="Referral Tracker" subtitle="New leads and referrals — follow-up status, at a glance." />
      <div className="flex flex-col gap-6 p-8">
        <ReferralsBoard initialRows={rows} today={toDateKey(todayInClinicTz())} canDelete={isDirector} />
      </div>
    </>
  );
}
