"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Manually pulls this week's GoHighLevel ad stats on demand — the GET
 * cron sync (see app/api/highlevel-sync/route.ts) only ever covers the
 * current and previous week automatically, so this is also how a director
 * backfills an older week the first time, or any week's history. */
export function SyncWeekButton({ weekEnding }: { weekEnding: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function sync() {
    setState("loading");
    const res = await fetch("/api/highlevel-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ week_ending: weekEnding }),
    });
    if (!res.ok) {
      setState("error");
      return;
    }
    setState("idle");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={sync}
      disabled={state === "loading"}
      title="Pull this week's lead and ad-spend numbers from GoHighLevel now"
      className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent disabled:opacity-50"
    >
      {state === "loading" ? "Syncing…" : state === "error" ? "Sync failed — retry" : "Sync this week"}
    </button>
  );
}
