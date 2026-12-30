"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/Field";
import { referralFlag } from "@/lib/referrals";
import { ReferralRow } from "@/components/referrals/ReferralsBoard";

const OUTCOMES: { value: ReferralRow["outcome"]; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "no_answer", label: "No answer" },
  { value: "booked", label: "Booked" },
  { value: "declined", label: "Declined" },
];

const OUTCOME_STYLE: Record<ReferralRow["outcome"], { color: string; bg: string }> = {
  pending: { color: "var(--color-muted)", bg: "var(--color-surface-raised)" },
  no_answer: { color: "var(--color-warning)", bg: "color-mix(in srgb, var(--color-warning) 15%, transparent)" },
  booked: { color: "var(--color-success)", bg: "color-mix(in srgb, var(--color-success) 15%, transparent)" },
  declined: { color: "var(--color-muted)", bg: "var(--color-surface-raised)" },
};

const FLAG_LABEL: Record<"needs_first_call" | "follow_up_overdue", string> = {
  needs_first_call: "Needs first call",
  follow_up_overdue: "Follow-up overdue",
};

/** Referral type — a fixed set now (was free text), matching the admin
 * team's own old sheet dropdown exactly, so it's a dropdown rather than a
 * blank box to type into. */
export const REFERRAL_TYPES = ["EPC", "DVA", "Workcover", "NDIS", "Gym membership", "Direct referral"];

const REFERRAL_TYPE_STYLE: Record<string, { color: string; bg: string }> = {
  EPC: { color: "#eab308", bg: "color-mix(in srgb, #eab308 15%, transparent)" },
  DVA: { color: "#f97316", bg: "color-mix(in srgb, #f97316 15%, transparent)" },
  Workcover: { color: "#22c55e", bg: "color-mix(in srgb, #22c55e 15%, transparent)" },
  NDIS: { color: "#9ca3af", bg: "color-mix(in srgb, #9ca3af 15%, transparent)" },
  "Gym membership": { color: "#ef4444", bg: "color-mix(in srgb, #ef4444 15%, transparent)" },
  "Direct referral": { color: "var(--color-muted)", bg: "var(--color-surface-raised)" },
};

const REFERRAL_TYPE_FALLBACK = { color: "var(--color-muted)", bg: "var(--color-surface-raised)" };

function referralTypeStyle(value: string | null): { color: string; bg: string } {
  return (value && REFERRAL_TYPE_STYLE[value]) || REFERRAL_TYPE_FALLBACK;
}

/** utm_source as GoHighLevel reports it on the lead ("facebook", "fb",
 * "instagram", "google", "google ads"...) — matched by substring, brand
 * colours, so Meta vs Google leads are distinguishable at a glance. */
function platformStyle(value: string | null): { color: string; bg: string } | null {
  if (!value) return null;
  const v = value.toLowerCase();
  if (/google/.test(v)) return { color: "#4285F4", bg: "color-mix(in srgb, #4285F4 15%, transparent)" };
  if (/face|fb|meta|insta/.test(v)) return { color: "#6366f1", bg: "color-mix(in srgb, #6366f1 15%, transparent)" };
  return null;
}

/**
 * GoHighLevel doesn't tell us what a lead actually enquired about (that's
 * not a field the sync pulls, and there's no reliable way to infer it from
 * a campaign name) — so Service stays something admin fills in by hand
 * either way. This is a <datalist> (suggestions, not a hard enum) built
 * from the real vocabulary in the admin team's old sheet, rather than a
 * strict dropdown, so a new/one-off service name never gets blocked.
 */
export const SERVICE_DATALIST_ID = "referral-service-options";
export const SERVICE_OPTIONS = [
  "Physio",
  "Jaw / TMJ / Headache",
  "Youth Membership",
  "Vestibular",
  "Move Strong / Osteoporosis",
  "Sports Physio",
  "Paediatrics",
  "Podiatry",
  "Women's Health",
  "Back",
];

/** Day/month only (no year) — compact enough for five steps to share one
 * table cell in the Process column. */
function formatDateCompact(v: string): string {
  const [, m, d] = v.split("-");
  return `${d}/${m}`;
}

/** Full day/month/year — for the one-off "Received" column, which (unlike
 * the Process column's tick-the-box steps) is just a plain record of when
 * the referral came in, so it keeps the year for a tracker that runs for
 * more than one. */
function formatDateFull(v: string): string {
  const [y, m, d] = v.split("-");
  return `${d}/${m}/${y}`;
}

export function ReferralsTable({
  rows,
  today,
  onChange,
  onDelete,
  canDelete,
}: {
  rows: ReferralRow[];
  today: string;
  onChange: (row: ReferralRow) => void;
  onDelete: (id: string) => void;
  canDelete: boolean;
}) {
  const hasOtherReferrals = rows.some((r) => r.category === "other_referral");

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="w-6 py-2 pl-0 pr-1 font-medium" />
            <th className="py-2 px-3 font-medium whitespace-nowrap">Received</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Name</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Phone</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Service</th>
            {hasOtherReferrals && <th className="py-2 px-3 font-medium whitespace-nowrap">Type</th>}
            <th className="py-2 px-3 font-medium whitespace-nowrap text-center">Process</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Outcome</th>
            <th className="py-2 px-3 font-medium">Notes</th>
            {canDelete && <th className="py-2 px-3 font-medium" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <ReferralTableRow
              key={row.id}
              row={row}
              today={today}
              onChange={onChange}
              onDelete={onDelete}
              canDelete={canDelete}
              showType={hasOtherReferrals}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One step in the five-step Process column (Nookal profile, Initial call,
 * SMS 1, Follow-up call, SMS 2) — the only thing admin interacts with is
 * the checkbox; the date is stamped automatically (today, client-side
 * optimistic + whatever the server confirms) and shown right under the
 * checkbox, not hidden behind a hover tooltip, matching the director's
 * "don't date anything, just tick the box" request. Narrow and
 * fixed-width so five of these sit snugly in one table cell instead of
 * five separate, mostly-empty table columns. */
function ProcessStep({
  label,
  fullLabel,
  done,
  date,
  onToggle,
}: {
  label: string;
  fullLabel: string;
  done: boolean;
  date: string | null;
  onToggle: (checked: boolean) => void;
}) {
  return (
    <div className="flex w-11 flex-col items-center gap-0.5" title={fullLabel}>
      <span className="text-[9px] leading-none text-muted">{label}</span>
      <input
        type="checkbox"
        aria-label={fullLabel}
        checked={done}
        onChange={(e) => onToggle(e.target.checked)}
        className="h-3.5 w-3.5 cursor-pointer rounded border-border bg-surface-raised accent-[color:var(--color-accent)]"
      />
      <span className="text-[9px] leading-none text-muted">{done && date ? formatDateCompact(date) : "\u00A0"}</span>
    </div>
  );
}

function ReferralTableRow({
  row,
  today,
  onChange,
  onDelete,
  canDelete,
  showType,
}: {
  row: ReferralRow;
  today: string;
  onChange: (row: ReferralRow) => void;
  onDelete: (id: string) => void;
  canDelete: boolean;
  showType: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const flag = referralFlag(row, today);

  async function patch(body: Record<string, unknown>, optimistic: Partial<ReferralRow>) {
    onChange({ ...row, ...optimistic });
    setSaving(true);
    try {
      const res = await fetch(`/api/referrals/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const { data } = await res.json();
        onChange(data as ReferralRow);
      } else {
        onChange(row); // revert
      }
    } catch {
      onChange(row);
    } finally {
      setSaving(false);
    }
  }

  async function deleteRow() {
    if (!window.confirm("Remove this referral? This can't be undone.")) return;
    setDeleting(true);
    const res = await fetch(`/api/referrals/${row.id}`, { method: "DELETE" });
    if (res.ok) onDelete(row.id);
    else setDeleting(false);
  }

  const name = [row.first_name, row.last_name].filter(Boolean).join(" ") || "—";

  return (
    <tr className={`border-b border-border/60 last:border-0 transition-opacity ${saving ? "opacity-60" : ""}`}>
      <td className="w-6 py-2 pl-0 pr-1">
        {flag && (
          <span
            title={FLAG_LABEL[flag]}
            className="block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: flag === "needs_first_call" ? "var(--color-danger)" : "var(--color-warning)" }}
          />
        )}
      </td>
      <td className="py-2 px-3 whitespace-nowrap text-xs text-muted">{formatDateFull(row.referral_date)}</td>
      <td className="py-2 px-3 whitespace-nowrap">
        {row.category === "ad_lead" ? (
          <span className="text-foreground">
            {name}
            {row.platform &&
              (() => {
                const style = platformStyle(row.platform);
                return (
                  <span
                    className="ml-1.5 rounded px-1 py-0.5 text-[10px] font-medium"
                    style={{ color: style?.color ?? "var(--color-muted)", backgroundColor: style?.bg }}
                  >
                    {row.platform}
                  </span>
                );
              })()}
          </span>
        ) : (
          <div className="flex gap-1">
            <Input
              value={row.first_name ?? ""}
              placeholder="First name"
              onChange={(e) => onChange({ ...row, first_name: e.target.value })}
              onBlur={(e) => patch({ firstName: e.target.value }, { first_name: e.target.value })}
              className="w-28 text-xs"
            />
            <Input
              value={row.last_name ?? ""}
              placeholder="Last name"
              onChange={(e) => onChange({ ...row, last_name: e.target.value })}
              onBlur={(e) => patch({ lastName: e.target.value }, { last_name: e.target.value })}
              className="w-28 text-xs"
            />
          </div>
        )}
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        {row.category === "ad_lead" ? (
          <span className="text-muted">{row.phone ?? "—"}</span>
        ) : (
          <Input
            value={row.phone ?? ""}
            placeholder="Mobile"
            onChange={(e) => onChange({ ...row, phone: e.target.value })}
            onBlur={(e) => patch({ phone: e.target.value }, { phone: e.target.value })}
            className="w-36 text-xs"
          />
        )}
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        <Input
          value={row.service ?? ""}
          placeholder="Service"
          list={SERVICE_DATALIST_ID}
          onChange={(e) => onChange({ ...row, service: e.target.value })}
          onBlur={(e) => patch({ service: e.target.value }, { service: e.target.value })}
          className="w-36 text-xs"
        />
      </td>
      {showType && (
        <td className="py-2 px-3 whitespace-nowrap">
          {row.category === "other_referral" && (
            <Select
              value={row.referral_type ?? ""}
              onChange={(e) => patch({ referralType: e.target.value }, { referral_type: e.target.value })}
              className="w-36 text-xs"
              style={{ color: referralTypeStyle(row.referral_type).color, backgroundColor: referralTypeStyle(row.referral_type).bg }}
            >
              <option value="">—</option>
              {/* A legacy value that predates this fixed list still shows, rather than silently disappearing */}
              {row.referral_type && !REFERRAL_TYPES.includes(row.referral_type) && (
                <option value={row.referral_type}>{row.referral_type}</option>
              )}
              {REFERRAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          )}
        </td>
      )}
      <td className="py-2 px-2">
        <div className="flex items-start justify-center gap-1">
          <ProcessStep
            label="Nookal"
            fullLabel="Nookal profile created"
            done={!!row.nookal_created_date}
            date={row.nookal_created_date}
            onToggle={(checked) => {
              const value = checked ? today : null;
              patch({ nookalCreatedDate: value }, { nookal_created_date: value });
            }}
          />
          <ProcessStep
            label="Call 1"
            fullLabel="Initial phone call made"
            done={!!row.phone_call_date}
            date={row.phone_call_date}
            onToggle={(checked) => {
              const value = checked ? today : null;
              patch({ phoneCallDate: value }, { phone_call_date: value });
            }}
          />
          <ProcessStep
            label="SMS 1"
            fullLabel="SMS 1 sent"
            done={!!row.sms_1_date}
            date={row.sms_1_date}
            onToggle={(checked) => {
              const value = checked ? today : null;
              patch({ sms1Date: value }, { sms_1_date: value });
            }}
          />
          <ProcessStep
            label="Call 2"
            fullLabel="Follow-up phone call made"
            done={!!row.follow_up_call_date}
            date={row.follow_up_call_date}
            onToggle={(checked) => {
              const value = checked ? today : null;
              patch({ followUpCallDate: value }, { follow_up_call_date: value });
            }}
          />
          <ProcessStep
            label="SMS 2"
            fullLabel="SMS 2 sent"
            done={!!row.sms_2_date}
            date={row.sms_2_date}
            onToggle={(checked) => {
              const value = checked ? today : null;
              patch({ sms2Date: value }, { sms_2_date: value });
            }}
          />
        </div>
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        <Select
          value={row.outcome}
          onChange={(e) => patch({ outcome: e.target.value }, { outcome: e.target.value as ReferralRow["outcome"] })}
          className="w-32 text-xs"
          style={{ color: OUTCOME_STYLE[row.outcome].color, backgroundColor: OUTCOME_STYLE[row.outcome].bg }}
        >
          {OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </td>
      <td className="min-w-56 py-2 px-3">
        <Input
          value={row.notes ?? ""}
          placeholder="Notes…"
          onChange={(e) => onChange({ ...row, notes: e.target.value })}
          onBlur={(e) => patch({ notes: e.target.value }, { notes: e.target.value })}
          className="w-full text-xs"
        />
      </td>
      {canDelete && (
        <td className="py-2 px-3 whitespace-nowrap">
          <button
            type="button"
            onClick={deleteRow}
            disabled={deleting}
            title="Remove"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-danger/15 hover:text-danger disabled:opacity-50"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18" />
              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            </svg>
          </button>
        </td>
      )}
    </tr>
  );
}
