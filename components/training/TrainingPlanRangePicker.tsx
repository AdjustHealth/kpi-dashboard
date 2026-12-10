"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Jumps the Training Plan board to a different date range — any day typed in either box is fine, the page itself snaps both ends out to the nearest Saturdays. */
export function TrainingPlanRangePicker({ from, to }: { from: string; to: string }) {
  const router = useRouter();
  const [fromVal, setFromVal] = useState(from);
  const [toVal, setToVal] = useState(to);

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <input
        type="date"
        value={fromVal}
        onChange={(e) => setFromVal(e.target.value)}
        className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground"
      />
      <span className="text-muted">to</span>
      <input
        type="date"
        value={toVal}
        onChange={(e) => setToVal(e.target.value)}
        className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground"
      />
      <button
        type="button"
        onClick={() => router.push(`/training/plan?from=${fromVal}&to=${toVal}`)}
        className="rounded-md border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent"
      >
        Go
      </button>
    </div>
  );
}
