"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/Field";
import { ReferralRow } from "@/components/referrals/ReferralsBoard";
import { SERVICE_DATALIST_ID, REFERRAL_TYPES } from "@/components/referrals/ReferralsTable";

const EMPTY = { firstName: "", lastName: "", phone: "", service: "", referralType: "" };

/** Referral date is set automatically to today, not typed in — matches the
 * "don't date anything, just add it" feedback this form is otherwise built
 * around. */
export function AddReferralForm({ today, onCreated }: { today: string; onCreated: (row: ReferralRow) => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 w-fit rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs font-semibold text-muted hover:border-accent hover:text-accent"
      >
        + Add referral
      </button>
    );
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, referralDate: today }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to add referral");
      const { data } = await res.json();
      onCreated(data as ReferralRow);
      setForm(EMPTY);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-lg border border-accent/50 bg-surface p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Input
          value={form.firstName}
          placeholder="First name"
          onChange={(e) => setForm({ ...form, firstName: e.target.value })}
          className="text-sm"
        />
        <Input
          value={form.lastName}
          placeholder="Last name"
          onChange={(e) => setForm({ ...form, lastName: e.target.value })}
          className="text-sm"
        />
        <Input
          value={form.phone}
          placeholder="Mobile"
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          className="text-sm"
        />
        <Input
          value={form.service}
          placeholder="Service"
          list={SERVICE_DATALIST_ID}
          onChange={(e) => setForm({ ...form, service: e.target.value })}
          className="text-sm"
        />
        <Select
          value={form.referralType}
          onChange={(e) => setForm({ ...form, referralType: e.target.value })}
          className="text-sm"
        >
          <option value="">Type…</option>
          {REFERRAL_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={submit}
          disabled={saving}
          className="rounded-md border border-accent px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10 disabled:opacity-50"
        >
          {saving ? "Adding…" : "Add referral"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setForm(EMPTY);
            setError(null);
          }}
          disabled={saving}
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted hover:text-foreground"
        >
          Cancel
        </button>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
}
