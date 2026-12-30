"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/Field";

/**
 * The one number this page can't pull from any system — Anika currently
 * types an estimated consult value straight into her tracking sheet by
 * hand (per the director: "average cost of a consultation"). Stored in
 * clinic_targets.values.avg_consult_value (the existing single-row
 * settings bag — see app/api/clinic-targets/route.ts) rather than a new
 * table, same as every other clinic-wide number that isn't tied to a
 * specific week/provider.
 */
export function AvgConsultValueSetting({ initialValue }: { initialValue: number | null }) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue?.toString() ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function save() {
    const n = Number(value);
    if (!value || Number.isNaN(n) || n < 0) {
      setState("error");
      return;
    }
    setState("saving");
    const res = await fetch("/api/clinic-targets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patch: { avg_consult_value: n } }),
    });
    if (!res.ok) {
      setState("error");
      return;
    }
    setState("saved");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2 text-xs text-muted">
      <span>Average consult value ($)</span>
      <Input
        type="number"
        min="0"
        step="1"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setState("idle");
        }}
        className="w-24"
      />
      <button
        type="button"
        onClick={save}
        disabled={state === "saving"}
        className="rounded-md border border-border px-3 py-1.5 font-medium text-foreground hover:border-accent hover:text-accent disabled:opacity-50"
      >
        {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "Save"}
      </button>
      {state === "error" && <span className="text-danger">Enter a valid number</span>}
    </div>
  );
}
