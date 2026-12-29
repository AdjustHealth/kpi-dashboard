"use client";

import { useState } from "react";
import { Input, Select, Textarea } from "@/components/ui/Field";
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

function dateInputValue(v: string | null): string {
  return v ?? "";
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
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="w-8 py-2 pl-0 pr-1 font-medium" />
            <th className="py-2 px-3 font-medium whitespace-nowrap">Date</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Name</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Phone</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Service / Type</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Outcome</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Phone call</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">F/U due</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">F/U done</th>
            <th className="py-2 px-3 font-medium whitespace-nowrap">Nookal</th>
            <th className="py-2 px-3 font-medium">Notes</th>
            {canDelete && <th className="py-2 px-3 font-medium" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <ReferralTableRow key={row.id} row={row} today={today} onChange={onChange} onDelete={onDelete} canDelete={canDelete} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReferralTableRow({
  row,
  today,
  onChange,
  onDelete,
  canDelete,
}: {
  row: ReferralRow;
  today: string;
  onChange: (row: ReferralRow) => void;
  onDelete: (id: string) => void;
  canDelete: boolean;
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
    <tr className={`border-b border-border/60 last:border-0 align-top transition-opacity ${saving ? "opacity-60" : ""}`}>
      <td className="w-8 py-2 pl-0 pr-1">
        {flag && (
          <span
            title={FLAG_LABEL[flag]}
            className="block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: flag === "needs_first_call" ? "var(--color-danger)" : "var(--color-warning)" }}
          />
        )}
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        <Input
          type="date"
          value={row.referral_date}
          onChange={(e) => onChange({ ...row, referral_date: e.target.value })}
          onBlur={(e) => patch({ referralDate: e.target.value }, { referral_date: e.target.value })}
          className="w-36 text-xs"
        />
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        {row.category === "ad_lead" ? (
          <>
            <span className="text-foreground">{name}</span>
            {row.platform && <div className="text-[10px] text-muted">{row.platform}</div>}
          </>
        ) : (
          <div className="flex flex-col gap-1">
            <Input
              value={row.first_name ?? ""}
              placeholder="First name"
              onChange={(e) => onChange({ ...row, first_name: e.target.value })}
              onBlur={(e) => patch({ firstName: e.target.value }, { first_name: e.target.value })}
              className="w-32 text-xs"
            />
            <Input
              value={row.last_name ?? ""}
              placeholder="Last name"
              onChange={(e) => onChange({ ...row, last_name: e.target.value })}
              onBlur={(e) => patch({ lastName: e.target.value }, { last_name: e.target.value })}
              className="w-32 text-xs"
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
            className="w-32 text-xs"
          />
        )}
      </td>
      <td className="py-2 px-3">
        <div className="flex flex-col gap-1">
          <Input
            value={row.service ?? ""}
            placeholder="Service"
            onChange={(e) => onChange({ ...row, service: e.target.value })}
            onBlur={(e) => patch({ service: e.target.value }, { service: e.target.value })}
            className="w-32 text-xs"
          />
          <Input
            value={row.referral_type ?? ""}
            placeholder="Type (EPC, Gym...)"
            onChange={(e) => onChange({ ...row, referral_type: e.target.value })}
            onBlur={(e) => patch({ referralType: e.target.value }, { referral_type: e.target.value })}
            className="w-32 text-xs"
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
      <td className="py-2 px-3 whitespace-nowrap">
        <Input
          type="date"
          value={dateInputValue(row.phone_call_date)}
          onChange={(e) => onChange({ ...row, phone_call_date: e.target.value || null })}
          onBlur={(e) => patch({ phoneCallDate: e.target.value || null }, { phone_call_date: e.target.value || null })}
          className="w-36 text-xs"
        />
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        <Input
          type="date"
          value={dateInputValue(row.follow_up_due_date)}
          onChange={(e) => onChange({ ...row, follow_up_due_date: e.target.value || null })}
          onBlur={(e) => patch({ followUpDueDate: e.target.value || null }, { follow_up_due_date: e.target.value || null })}
          className="w-36 text-xs"
        />
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        <Input
          type="date"
          value={dateInputValue(row.follow_up_call_date)}
          onChange={(e) => onChange({ ...row, follow_up_call_date: e.target.value || null })}
          onBlur={(e) => patch({ followUpCallDate: e.target.value || null }, { follow_up_call_date: e.target.value || null })}
          className="w-36 text-xs"
        />
      </td>
      <td className="py-2 px-3 whitespace-nowrap">
        <Input
          value={row.nookal_client_initials ?? ""}
          placeholder="Initials"
          onChange={(e) => onChange({ ...row, nookal_client_initials: e.target.value })}
          onBlur={(e) => patch({ nookalClientInitials: e.target.value }, { nookal_client_initials: e.target.value })}
          className="w-20 text-xs"
        />
      </td>
      <td className="min-w-56 py-2 px-3">
        <Textarea
          value={row.notes ?? ""}
          placeholder="Notes…"
          rows={2}
          onChange={(e) => onChange({ ...row, notes: e.target.value })}
          onBlur={(e) => patch({ notes: e.target.value }, { notes: e.target.value })}
          className="w-full resize-none text-xs"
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
