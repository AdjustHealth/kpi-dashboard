import { PageHeader } from "@/components/nav/PageHeader";
import { Card } from "@/components/ui/Card";
import { AvgConsultValueSetting } from "@/components/marketing/AvgConsultValueSetting";
import { createClient } from "@/lib/supabase/server";
import { requireSection } from "@/lib/auth/access";

interface ReferralForAnalysis {
  referral_date: string;
  outcome: "pending" | "no_answer" | "booked" | "declined";
}

interface AdStatForAnalysis {
  platform: "meta" | "google";
  week_ending: string;
  spend: number | null;
}

interface MonthRow {
  month: string; // YYYY-MM
  leads: number;
  booked: number;
  closeRatePct: number | null;
  estRevenue: number;
  googleSpend: number;
  metaSpend: number;
  totalSpend: number;
  profit: number;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
}

function formatCurrency(n: number): string {
  return n.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
}

/**
 * Replaces the month-by-month block of Anika's own "Lead Tracker 2.0"
 * sheet (leads / booked / close rate / est revenue / ad spend / profit per
 * month) with the same formula, sourced from data this app already has —
 * no new GoHighLevel Opportunities sync, no Nookal phone-matching (that
 * needs a Nookal export with phone numbers, which none of the currently
 * uploaded weekly reports include — see the Referral Tracker's own
 * Nookal-matching note). "Booked" comes from the Referral Tracker's own
 * outcome field (what admin already ticks day-to-day), ad spend from the
 * highlevel_ad_stats already synced for the Overview page; only the
 * per-consult $ value has nowhere to be pulled from automatically, so it
 * stays a manually-set number (AvgConsultValueSetting) exactly like it is
 * in Anika's sheet today.
 */
export default async function MarketingAnalysisPage() {
  await requireSection("marketing");

  const supabase = await createClient();
  const [{ data: referralsData }, { data: adStatsData }, { data: targetsData }] = await Promise.all([
    supabase.from("referrals").select("referral_date, outcome").eq("category", "ad_lead"),
    supabase.from("highlevel_ad_stats").select("platform, week_ending, spend"),
    supabase.from("clinic_targets").select("values").eq("id", "clinic").maybeSingle(),
  ]);

  const referrals = (referralsData ?? []) as ReferralForAnalysis[];
  const adStats = (adStatsData ?? []) as AdStatForAnalysis[];
  const avgConsultValue = (targetsData?.values as Record<string, unknown> | undefined)?.avg_consult_value;
  const avgConsultValueNum = typeof avgConsultValue === "number" ? avgConsultValue : null;

  const months = new Map<string, MonthRow>();
  function monthRow(month: string): MonthRow {
    let row = months.get(month);
    if (!row) {
      row = { month, leads: 0, booked: 0, closeRatePct: null, estRevenue: 0, googleSpend: 0, metaSpend: 0, totalSpend: 0, profit: 0 };
      months.set(month, row);
    }
    return row;
  }

  for (const r of referrals) {
    const month = r.referral_date.slice(0, 7);
    const row = monthRow(month);
    row.leads += 1;
    if (r.outcome === "booked") row.booked += 1;
  }

  for (const stat of adStats) {
    const month = stat.week_ending.slice(0, 7);
    const row = monthRow(month);
    if (stat.platform === "google") row.googleSpend += stat.spend ?? 0;
    else row.metaSpend += stat.spend ?? 0;
  }

  const rows = [...months.values()].sort((a, b) => b.month.localeCompare(a.month));
  for (const row of rows) {
    row.closeRatePct = row.leads > 0 ? (row.booked / row.leads) * 100 : null;
    row.estRevenue = avgConsultValueNum != null ? row.booked * avgConsultValueNum : 0;
    row.totalSpend = row.googleSpend + row.metaSpend;
    row.profit = row.estRevenue - row.totalSpend;
  }

  return (
    <>
      <PageHeader
        title="Data Analysis"
        subtitle="Leads, bookings and spend by month — the same formula as Anika's Lead Tracker sheet, kept in sync automatically."
      />
      <div className="flex flex-col gap-6 p-8">
        <div className="flex items-center justify-between">
          <p className="max-w-2xl text-xs text-muted">
            Leads and booked counts come from the Referral Tracker&apos;s own Ad Leads outcome; spend comes from the ad
            stats already synced on the Overview tab. Revenue is an estimate (booked × average consult value below) —
            it isn&apos;t matched against what clients actually paid in Nookal.
          </p>
          <AvgConsultValueSetting initialValue={avgConsultValueNum} />
        </div>

        <Card>
          {rows.length === 0 ? (
            <p className="text-sm text-muted">No ad-lead or ad-spend data yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 px-3 font-medium whitespace-nowrap">Month</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Leads</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Booked</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Close rate</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Est. revenue</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Google spend</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Meta spend</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Total spend</th>
                    <th className="py-2 px-3 font-medium whitespace-nowrap text-right">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.month} className="border-b border-border/60 last:border-0">
                      <td className="py-2 px-3 whitespace-nowrap font-medium text-foreground">{monthLabel(row.month)}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">{row.leads}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">{row.booked}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">
                        {row.closeRatePct != null ? `${row.closeRatePct.toFixed(0)}%` : "—"}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">{formatCurrency(row.estRevenue)}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">{formatCurrency(row.googleSpend)}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">{formatCurrency(row.metaSpend)}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-right">{formatCurrency(row.totalSpend)}</td>
                      <td
                        className="py-2 px-3 whitespace-nowrap text-right font-medium"
                        style={{ color: row.profit >= 0 ? "var(--color-success)" : "var(--color-danger)" }}
                      >
                        {formatCurrency(row.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
