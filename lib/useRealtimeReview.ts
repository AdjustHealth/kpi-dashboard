"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

// Every field on a Performance Review that's actually editable (and so
// needs syncing) — kpi_rollups/goals/etc. computed at Prep Review time are
// deliberately left out, same reasoning as meeting_notes only syncing its
// own editable keys.
const SYNCED_KEYS = [
  "reviewer",
  "review_date",
  "goals_reflection",
  "proud_of",
  "areas_for_growth",
  "other_notes",
  "new_goals",
  "kpa_rollups",
  "window_override",
  "kpi_notes",
  "kpa_notes",
  "bonus_summary",
  "completed_at",
] as const;

/**
 * Live-syncs a Performance Review's fields across everyone viewing it at
 * once (e.g. the director and the provider both filling in the same review
 * simultaneously) via Supabase Realtime (see migration 0073) — same pattern
 * as useRealtimeMeetingNotes. A field the local user has focused is left
 * out of incoming updates so a remote save mid-keystroke can't clobber it;
 * it's picked up as soon as focus leaves. Several of these fields (proud_of,
 * new_goals, kpi_notes, etc.) are a single jsonb/array column covering
 * several on-screen boxes, so one shared active-key per column — not per
 * box — is what actually prevents a remote save from wiping out a sibling
 * box's text while this box is still being typed in.
 */
export function useRealtimeReview(
  reviewId: string,
  onRemoteChange: (patch: Record<string, unknown>) => void
) {
  const instanceId = useId();
  const activeKeys = useRef<Set<string>>(new Set());
  const onRemoteChangeRef = useRef(onRemoteChange);
  // Same stale-event guard as useRealtimeMeetingNotes — Realtime delivery
  // isn't guaranteed to preserve write order, so only ever move forward in
  // time using the row's own updated_at.
  const lastAppliedAt = useRef<string | null>(null);
  useEffect(() => {
    onRemoteChangeRef.current = onRemoteChange;
  });

  useEffect(() => {
    lastAppliedAt.current = null;
    const supabase = createClient();
    const channel = supabase
      .channel(`performance_review:${reviewId}:${instanceId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "performance_reviews",
          filter: `id=eq.${reviewId}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown> | null;
          if (!row) return;
          const updatedAt = row.updated_at as string | undefined;
          if (updatedAt) {
            if (lastAppliedAt.current && updatedAt <= lastAppliedAt.current) return;
            lastAppliedAt.current = updatedAt;
          }
          const remote: Record<string, unknown> = {};
          for (const key of SYNCED_KEYS) {
            if (activeKeys.current.has(key)) continue;
            remote[key] = row[key];
          }
          onRemoteChangeRef.current(remote);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [reviewId, instanceId]);

  const markActive = useCallback((key: string) => {
    activeKeys.current.add(key);
  }, []);
  const markInactive = useCallback((key: string) => {
    activeKeys.current.delete(key);
  }, []);

  return { markActive, markInactive };
}
