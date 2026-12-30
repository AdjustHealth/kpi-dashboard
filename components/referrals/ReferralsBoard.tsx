"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { ReferralsTable, SERVICE_DATALIST_ID, SERVICE_OPTIONS } from "@/components/referrals/ReferralsTable";
import { AddReferralForm } from "@/components/referrals/AddReferralForm";
import { referralFlag } from "@/lib/referrals";

export interface ReferralRow {
  id: string;
  highlevel_lead_id: string | null;
  category: "ad_lead" | "other_referral";
  platform: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  phone_normalized: string | null;
  service: string | null;
  referral_type: string | null;
  referral_date: string;
  outcome: "pending" | "no_answer" | "booked" | "declined";
  nookal_created_date: string | null;
  phone_call_date: string | null;
  sms_1_date: string | null;
  follow_up_call_date: string | null;
  sms_2_date: string | null;
  notes: string | null;
}

const TABS: { key: ReferralRow["category"]; label: string; description: string }[] = [
  { key: "ad_lead", label: "Ad Leads", description: "Google & Meta, synced daily from GoHighLevel" },
  { key: "other_referral", label: "Other Referrals", description: "EPC, Workcover, DVA, NDIS, direct referrals" },
];

export function ReferralsBoard({
  initialRows,
  today,
  canDelete,
}: {
  initialRows: ReferralRow[];
  today: string;
  /** Hides the delete action for non-directors — matches migration 0084's "directors delete referrals" RLS policy. */
  canDelete: boolean;
}) {
  const [rows, setRows] = useState(initialRows);
  const [tab, setTab] = useState<ReferralRow["category"]>("ad_lead");

  const tabRows = useMemo(() => rows.filter((r) => r.category === tab), [rows, tab]);
  const counts = useMemo(() => {
    return Object.fromEntries(
      TABS.map(({ key }) => {
        const inCategory = rows.filter((r) => r.category === key);
        const overdue = inCategory.filter((r) => referralFlag(r, today) !== null).length;
        return [key, { total: inCategory.length, overdue }];
      })
    ) as Record<ReferralRow["category"], { total: number; overdue: number }>;
  }, [rows, today]);

  function upsertRow(row: ReferralRow) {
    setRows((prev) => {
      const exists = prev.some((r) => r.id === row.id);
      return exists ? prev.map((r) => (r.id === row.id ? row : r)) : [row, ...prev];
    });
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <>
      {/* Shared across both tabs/components so it's always in the DOM, even
          when the table that owns a row is unmounted (e.g. an empty tab). */}
      <datalist id={SERVICE_DATALIST_ID}>
        {SERVICE_OPTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-lg border px-4 py-2.5 text-left transition-colors ${
              tab === t.key ? "border-accent bg-accent/10" : "border-border bg-surface hover:border-accent/50"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">{t.label}</span>
              <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-muted">
                {counts[t.key]?.total ?? 0}
              </span>
              {(counts[t.key]?.overdue ?? 0) > 0 && (
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{ color: "var(--color-danger)", backgroundColor: "color-mix(in srgb, var(--color-danger) 15%, transparent)" }}
                >
                  {counts[t.key].overdue} overdue
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted">{t.description}</p>
          </button>
        ))}
      </div>

      <Card>
        {tab === "other_referral" && <AddReferralForm today={today} onCreated={upsertRow} />}
        {tabRows.length === 0 ? (
          <p className="text-sm text-muted">
            {tab === "ad_lead" ? "No ad leads synced yet." : "No other referrals logged yet — add one above."}
          </p>
        ) : (
          <ReferralsTable rows={tabRows} today={today} onChange={upsertRow} onDelete={removeRow} canDelete={canDelete} />
        )}
      </Card>
    </>
  );
}
