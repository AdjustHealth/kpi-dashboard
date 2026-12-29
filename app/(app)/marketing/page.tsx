import { PageHeader } from "@/components/nav/PageHeader";
import { Card } from "@/components/ui/Card";
import { SyncWeekButton } from "@/components/marketing/SyncWeekButton";
import { createClient } from "@/lib/supabase/server";
import { requireSection } from "@/lib/auth/access";
import { defaultWeekEnding, formatWeekLabel } from "@/lib/week";

interface AdStatRow {
  platform: "meta" | "google";
  campaign_id: string;
  campaign_name: string | null;
  impressions: number | null;
  clicks: number | null;
  spend: number | null;
  conversions: number | null;
}

interface LeadRow {
  id: string;
  utm_campaign: string | null;
  utm_source: string | null;
  source: string | null;
  first_name: string | null;
  last_name: string | null;
  date_added: string;
}

function formatCurrency(n: number): string {
  return n.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
}

function formatNumber(n: number): string {
  return n.toLocaleString("en-AU");
}

function weekRange(weekEnding: string): { startIso: string; endIsoExclusive: string } {
  const end = new Date(`${weekEnding}T00:00:00Z`);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  const endExclusive = new Date(end);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  return { startIso: start.toISOString(), endIsoExclusive: endExclusive.toISOString() };
}

export default async function MarketingPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireSection("marketing");
  const { week: weekParam } = await searchParams;
  const week = weekParam ?? defaultWeekEnding();
  const { startIso, endIsoExclusive } = weekRange(week);

  const supabase = await createClient();
  const [{ data: adStatsData }, { data: leadsData }] = await Promise.all([
    supabase.from("highlevel_ad_stats").select("platform, campaign_id, campaign_name, impressions, clicks, spend, conversions").eq("week_ending", week),
    supabase
      .from("highlevel_leads")
      .select("id, utm_campaign, utm_source, source, first_name, last_name, date_added")
      .gte("date_added", startIso)
      .lt("date_added", endIsoExclusive)
      .order("date_added", { ascending: false }),
  ]);

  const adStats = (adStatsData ?? []) as AdStatRow[];
  const leads = (leadsData ?? []) as LeadRow[];

  const leadsByCampaign = new Map<string, number>();
  for (const lead of leads) {
    if (!lead.utm_campaign) continue;
    leadsByCampaign.set(lead.utm_campaign, (leadsByCampaign.get(lead.utm_campaign) ?? 0) + 1);
  }

  const totalSpend = adStats.reduce((sum, r) => sum + (r.spend ?? 0), 0);
  const totalImpressions = adStats.reduce((sum, r) => sum + (r.impressions ?? 0), 0);
  const totalClicks = adStats.reduce((sum, r) => sum + (r.clicks ?? 0), 0);
  const metaSpend = adStats.filter((r) => r.platform === "meta").reduce((sum, r) => sum + (r.spend ?? 0), 0);
  const googleSpend = adStats.filter((r) => r.platform === "google").reduce((sum, r) => sum + (r.spend ?? 0), 0);

  const sortedCampaigns = [...adStats].sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0));

  return (
    <>
      <PageHeader title="Marketing" subtitle="Leads and ad spend pulled from GoHighLevel (Meta + Google)." />
      <div className="flex flex-col gap-6 p-8">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted">
            Week ending {formatWeekLabel(week)}. Lead counts and ad spend only — booking-match and revenue/profit are a
            separate phase, pending a phone-matching strategy and business-formula sign-off with the director.
          </p>
          <SyncWeekButton weekEnding={week} />
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card title="Leads">
            <p className="text-2xl font-semibold text-foreground">{formatNumber(leads.length)}</p>
          </Card>
          <Card title="Total Ad Spend">
            <p className="text-2xl font-semibold text-foreground">{formatCurrency(totalSpend)}</p>
          </Card>
          <Card title="Meta Spend">
            <p className="text-2xl font-semibold text-foreground">{formatCurrency(metaSpend)}</p>
          </Card>
          <Card title="Google Spend">
            <p className="text-2xl font-semibold text-foreground">{formatCurrency(googleSpend)}</p>
          </Card>
        </div>

        <Card title="Campaigns this week">
          {sortedCampaigns.length === 0 ? (
            <p className="text-sm text-muted">No ad spend synced for this week yet — try &quot;Sync this week&quot; above.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="pb-2 font-medium">Campaign</th>
                  <th className="pb-2 font-medium">Platform</th>
                  <th className="pb-2 font-medium text-right">Spend</th>
                  <th className="pb-2 font-medium text-right">Impressions</th>
                  <th className="pb-2 font-medium text-right">Clicks</th>
                  <th className="pb-2 font-medium text-right">Leads</th>
                </tr>
              </thead>
              <tbody>
                {sortedCampaigns.map((row) => (
                  <tr key={`${row.platform}-${row.campaign_id}`} className="border-b border-border last:border-0">
                    <td className="py-2 text-foreground">{row.campaign_name ?? row.campaign_id}</td>
                    <td className="py-2 capitalize text-muted">{row.platform}</td>
                    <td className="py-2 text-right text-foreground">{formatCurrency(row.spend ?? 0)}</td>
                    <td className="py-2 text-right text-muted">{formatNumber(row.impressions ?? 0)}</td>
                    <td className="py-2 text-right text-muted">{formatNumber(row.clicks ?? 0)}</td>
                    <td className="py-2 text-right text-muted">{leadsByCampaign.get(row.campaign_id) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-3 text-xs text-muted">
            Impressions/clicks/spend total {formatNumber(totalImpressions)} impressions and {formatNumber(totalClicks)} clicks
            this week. &quot;Leads&quot; is a direct match on GoHighLevel&apos;s own campaign-id attribution for the lead&apos;s first touch —
            not every lead carries one, so this undercounts rather than guesses.
          </p>
        </Card>

        <Card title="Recent leads">
          {leads.length === 0 ? (
            <p className="text-sm text-muted">No leads synced for this week yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Source</th>
                  <th className="pb-2 font-medium">Added</th>
                </tr>
              </thead>
              <tbody>
                {leads.slice(0, 25).map((lead) => (
                  <tr key={lead.id} className="border-b border-border last:border-0">
                    <td className="py-2 text-foreground">{[lead.first_name, lead.last_name].filter(Boolean).join(" ") || "—"}</td>
                    <td className="py-2 text-muted">{lead.source ?? lead.utm_source ?? "—"}</td>
                    <td className="py-2 text-muted">{new Date(lead.date_added).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {leads.length > 25 && <p className="mt-3 text-xs text-muted">Showing the 25 most recent of {leads.length} leads this week.</p>}
        </Card>
      </div>
    </>
  );
}
