"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { SaveIndicator } from "@/components/ui/SaveIndicator";
import { Input, Textarea } from "@/components/ui/Field";
import { TrendDelta } from "@/components/charts/TrendDelta";
import { KpiProgressBar } from "@/components/charts/KpiProgressBar";
import { STATUS } from "@/components/charts/palette";
import { targetColor } from "@/lib/targetColor";
import { computeSpecialtyCalcMetrics } from "@/lib/providerCalc";
import { formatValue } from "@/lib/format";
import { formatWeekLabel } from "@/lib/week";
import { useBatchedAutosave } from "@/lib/useBatchedAutosave";
import { useRealtimeReview } from "@/lib/useRealtimeReview";
import { ROLLING_WINDOWS } from "@/lib/performanceReview";
import { metricFieldsForRole, kpaGroupsForRole, KPA_RATING_LABELS, KPA_RATINGS, KpaRating } from "@/lib/providerSchema";
import { Provider } from "@/lib/types";
import { PerformanceReviewRecord, ReviewHistoryRow, PreviousReviewRollups } from "@/lib/reviewsData";

const RATING_COLOR: Record<KpaRating, string> = {
  above_and_beyond: STATUS.good,
  demonstrated: STATUS.warning,
  not_met: STATUS.critical,
  not_applicable: "#8b93a5",
};

interface NewGoal {
  text: string;
  how: string;
}
interface NewGoals {
  short_term: NewGoal[];
  long_term: NewGoal[];
}
interface GoalReflection {
  text: string;
  achieved: boolean;
  note: string;
}

function pad3<T>(arr: T[] | undefined, empty: T): T[] {
  const a = arr ?? [];
  return [0, 1, 2].map((i) => a[i] ?? empty);
}


export function ReviewDetailView({
  review,
  provider,
  history,
  cadenceMonths,
  targets,
  weeklySeries,
  previousReview,
}: {
  review: PerformanceReviewRecord;
  provider: Provider;
  history: ReviewHistoryRow[];
  cadenceMonths: number;
  targets: Record<string, unknown>;
  /** Every stored week for this provider, oldest first — for the sparkline next to each rollup number. */
  weeklySeries: { week_ending: string; metrics: Record<string, unknown> }[];
  /** The provider's immediately preceding completed review's rollups, null if this is their first. */
  previousReview: PreviousReviewRollups | null;
}) {
  const router = useRouter();
  const [reviewer, setReviewer] = useState(review.reviewer ?? "");
  const [reviewDate, setReviewDate] = useState(review.review_date);
  const [goalsReflection, setGoalsReflection] = useState<GoalReflection[]>(
    (review.goals_reflection ?? []).map((g) => ({ ...g, note: g.note ?? "" }))
  );
  const [proudOf, setProudOf] = useState<string[]>(pad3(review.proud_of, ""));
  const [areasForGrowth, setAreasForGrowth] = useState<string[]>(pad3(review.areas_for_growth, ""));
  const [otherNotes, setOtherNotes] = useState(review.other_notes ?? "");
  const [newGoals, setNewGoals] = useState<NewGoals>({
    short_term: pad3(review.new_goals?.short_term, { text: "", how: "" }),
    long_term: pad3(review.new_goals?.long_term, { text: "", how: "" }),
  });
  const [completing, setCompleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [completedAt, setCompletedAt] = useState(review.completed_at);
  const [kpaRollups, setKpaRollups] = useState(review.kpa_rollups);
  const [windowOverride, setWindowOverride] = useState<"6mth" | "1yr" | null>(review.window_override ?? null);
  const [kpiNotes, setKpiNotes] = useState<Record<string, string>>(review.kpi_notes ?? {});
  const [kpaNotes, setKpaNotes] = useState<Record<string, string>>(review.kpa_notes ?? {});
  const [bonusSummary, setBonusSummary] = useState<Record<string, unknown>>(review.bonus_summary ?? {});
  const [openKey, setOpenKey] = useState<string | null>(null);

  const { status, set, flush } = useBatchedAutosave(async (patch) => {
    const res = await fetch("/api/performance-reviews", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: review.id, patch }),
    });
    if (!res.ok) throw new Error("save failed");
  });

  // Lets whoever else has this review open at the same time (e.g. the
  // director and the provider both filling it in together) see each
  // other's saves live instead of one overwriting the other's work on the
  // next autosave — see useRealtimeReview for why fields are left alone
  // while this browser has them focused.
  const { markActive, markInactive } = useRealtimeReview(review.id, (remote) => {
    if ("reviewer" in remote) setReviewer((remote.reviewer as string) ?? "");
    if ("review_date" in remote) setReviewDate(remote.review_date as string);
    if ("goals_reflection" in remote) {
      setGoalsReflection((remote.goals_reflection as GoalReflection[] | undefined ?? []).map((g) => ({ ...g, note: g.note ?? "" })));
    }
    if ("proud_of" in remote) setProudOf(pad3(remote.proud_of as string[] | undefined, ""));
    if ("areas_for_growth" in remote) setAreasForGrowth(pad3(remote.areas_for_growth as string[] | undefined, ""));
    if ("other_notes" in remote) setOtherNotes((remote.other_notes as string) ?? "");
    if ("new_goals" in remote) {
      const ng = remote.new_goals as NewGoals | undefined;
      setNewGoals({
        short_term: pad3(ng?.short_term, { text: "", how: "" }),
        long_term: pad3(ng?.long_term, { text: "", how: "" }),
      });
    }
    if ("kpa_rollups" in remote) setKpaRollups((remote.kpa_rollups as typeof kpaRollups) ?? {});
    if ("window_override" in remote) setWindowOverride((remote.window_override as "6mth" | "1yr" | null) ?? null);
    if ("kpi_notes" in remote) setKpiNotes((remote.kpi_notes as Record<string, string>) ?? {});
    if ("kpa_notes" in remote) setKpaNotes((remote.kpa_notes as Record<string, string>) ?? {});
    if ("bonus_summary" in remote) setBonusSummary((remote.bonus_summary as Record<string, unknown>) ?? {});
    if ("completed_at" in remote) setCompletedAt((remote.completed_at as string | null) ?? null);
  });
  function fieldFocusHandlers(key: string) {
    return {
      onFocus: () => markActive(key),
      onBlur: () => markInactive(key),
    };
  }

  async function completeReview() {
    await flush();
    setCompleting(true);
    const res = await fetch("/api/performance-reviews", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: review.id, complete: true }),
    });
    setCompleting(false);
    if (res.ok) {
      setCompletedAt(new Date().toISOString());
      router.refresh();
    }
  }

  // Re-snapshots this draft's KPI/KPA rollups, bonus pacing and goals
  // reflection to right now, leaving reviewer/notes/proud-of/new goals
  // untouched — see the `refresh` branch of PATCH /api/performance-reviews.
  // A full reload (not router.refresh()) because every number on this page
  // is client-side state seeded once from the initial props; only a fresh
  // server render + remount actually picks up the new snapshot.
  async function refreshReview() {
    setRefreshing(true);
    const res = await fetch("/api/performance-reviews", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: review.id, refresh: true }),
    });
    if (res.ok) window.location.reload();
    else setRefreshing(false);
  }

  const metricFields = metricFieldsForRole(provider.role, provider.targets).filter((f) => f.key in review.kpi_rollups);
  const specialtyFields = (provider.specialty_metrics ?? []).filter((f) => f.key in review.kpi_rollups);
  const kpaGroups = kpaGroupsForRole(provider.role);
  // Just the one window that matches this provider's actual review cadence
  // (6-monthly providers see 6mth, everyone else sees 1yr) rather than
  // showing both side by side — a provider is only ever assessed against
  // their own cadence, so the other window was dead weight on the table.
  // Manually overridable per review (windowOverride) since a provider's
  // real-world cadence can change without this being updated in sync.
  const effectiveWindowKey = windowOverride ?? (cadenceMonths === 6 ? "6mth" : "1yr");
  const windows = ROLLING_WINDOWS.filter((w) => w.key === effectiveWindowKey);

  function setWindow(key: "6mth" | "1yr") {
    setWindowOverride(key);
    set("window_override", key);
  }

  function updateKpaRating(fieldKey: string, windowKey: string, rating: KpaRating) {
    const next = { ...kpaRollups, [fieldKey]: { ...kpaRollups[fieldKey], [windowKey]: rating } };
    setKpaRollups(next);
    set("kpa_rollups", next);
  }

  function updateKpiNote(fieldKey: string, text: string) {
    const next = { ...kpiNotes, [fieldKey]: text };
    setKpiNotes(next);
    set("kpi_notes", next);
  }

  function updateKpaNote(fieldKey: string, text: string) {
    const next = { ...kpaNotes, [fieldKey]: text };
    setKpaNotes(next);
    set("kpa_notes", next);
  }

  function updateBonusSummary(patch: Record<string, unknown>) {
    const next = { ...bonusSummary, ...patch };
    setBonusSummary(next);
    set("bonus_summary", next);
  }

  const hasBonusSummary = typeof bonusSummary.cumulative_turnover === "number";
  // The big annual-target progress bar at the top of Bonus & Growth —
  // cumulative turnover against the provider's full annual_turnover_target
  // (e.g. "$152,340 of $200,000"), distinct from pacing_pct (time-adjusted:
  // are they ahead/behind SCHEDULE, not just behind the total dollar figure).
  // Both matter and both get shown, but the raw annual-target progress is
  // the headline number the director actually wants to see at a glance.
  const cumulativeTurnover = hasBonusSummary ? (bonusSummary.cumulative_turnover as number) : null;
  const annualTurnoverTarget = typeof targets.annual_turnover_target === "number" ? (targets.annual_turnover_target as number) : null;
  const annualProgressPct =
    cumulativeTurnover !== null && annualTurnoverTarget ? Math.min(100, (cumulativeTurnover / annualTurnoverTarget) * 100) : null;
  const bonusPacingPct = typeof bonusSummary.pacing_pct === "number" ? (bonusSummary.pacing_pct as number) : null;
  const bonusOnTrack = bonusPacingPct !== null && bonusPacingPct >= 100;
  const bonusBaseTargetCumulative = typeof bonusSummary.base_target_cumulative === "number" ? (bonusSummary.base_target_cumulative as number) : null;
  const bonusTurnoverGap =
    cumulativeTurnover !== null && bonusBaseTargetCumulative !== null ? cumulativeTurnover - bonusBaseTargetCumulative : null;

  // A calc-source specialty metric (e.g. Marcio's Headache Total = Init + Sub)
  // is never itself written to provider_weekly.metrics — recompute it into
  // each week before drawing its sparkline, same as the rollups above.
  const specialtyMetricsList = provider.specialty_metrics ?? [];
  const hasCalcSpecialty = specialtyMetricsList.some((m) => m.source === "calc");
  const augmentedWeeklySeries = hasCalcSpecialty
    ? weeklySeries.map((w) => ({ ...w, metrics: { ...w.metrics, ...computeSpecialtyCalcMetrics(specialtyMetricsList, w.metrics) } }))
    : weeklySeries;

  function sparklineValues(fieldKey: string): (number | null)[] {
    return augmentedWeeklySeries.map((w) => (typeof w.metrics[fieldKey] === "number" ? (w.metrics[fieldKey] as number) : null));
  }

  const kpiFieldsWithTargets = metricFields.filter((f) => typeof targets[f.key] === "number" && f.betterWhen);

  return (
    <div className="flex flex-col gap-6 p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span>
            <span className="text-muted">Review Date </span>
            <input
              type="date"
              value={reviewDate}
              onChange={(e) => {
                setReviewDate(e.target.value);
                set("review_date", e.target.value);
              }}
              {...fieldFocusHandlers("review_date")}
              className="rounded-md border border-border bg-surface-raised px-2 py-1 text-sm text-foreground"
            />
          </span>
          <span>
            <span className="text-muted">Reviewer </span>
            <input
              value={reviewer}
              placeholder="e.g. Michael"
              onChange={(e) => {
                setReviewer(e.target.value);
                set("reviewer", e.target.value);
              }}
              {...fieldFocusHandlers("reviewer")}
              className="w-32 rounded-md border border-border bg-surface-raised px-2 py-1 text-sm text-foreground"
            />
          </span>
          <span className="rounded-full bg-accent-secondary/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent-secondary">
            {cadenceMonths === 6 ? "6-Monthly" : "Annual"}
          </span>
          <span className="flex items-center gap-1 rounded-full border border-border bg-surface-raised p-0.5 text-[11px] font-medium">
            {(["6mth", "1yr"] as const).map((key) => (
              <button
                key={key}
                type="button"
                title="Which rolling window this review's KPI/KPA tables show — defaults to the provider's cadence above, but can be switched here if that's changed"
                onClick={() => setWindow(key)}
                className="rounded-full px-2 py-0.5 transition-colors"
                style={
                  effectiveWindowKey === key
                    ? { backgroundColor: "var(--color-accent)", color: "var(--color-accent-foreground)" }
                    : { color: "var(--color-muted)" }
                }
              >
                {key === "6mth" ? "6 Month" : "1 Year"}
              </button>
            ))}
          </span>
          <span
            className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
            style={
              completedAt
                ? { color: "var(--color-success)", backgroundColor: "color-mix(in srgb, var(--color-success) 15%, transparent)" }
                : { color: "var(--color-muted)", backgroundColor: "var(--color-surface-raised)" }
            }
          >
            {completedAt ? `Completed ${formatWeekLabel(completedAt.slice(0, 10))}` : "In Progress"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <SaveIndicator status={status} />
          {!completedAt && (
            <button
              type="button"
              onClick={refreshReview}
              disabled={refreshing}
              title="Re-snapshot the KPI/KPA numbers and goals reflection to today, keeping anything already typed in"
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent disabled:opacity-50"
            >
              {refreshing ? "Refreshing…" : "Refresh Numbers"}
            </button>
          )}
          <button
            type="button"
            onClick={completeReview}
            disabled={completing}
            className="rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-50"
          >
            {completing ? "Completing…" : completedAt ? "Mark Complete Again" : "Complete Review"}
          </button>
        </div>
      </div>

      {goalsReflection.length > 0 && (
        <Card title="Goals Reflection - From Last Review">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3 font-medium">Goal</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">Notes from this review</th>
                </tr>
              </thead>
              <tbody>
                {goalsReflection.map((g, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0 align-top">
                    <td className="py-2.5 pr-3 max-w-sm text-foreground">{g.text}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={
                          g.achieved
                            ? { color: "var(--color-success)", backgroundColor: "color-mix(in srgb, var(--color-success) 15%, transparent)" }
                            : { color: "var(--color-warning)", backgroundColor: "color-mix(in srgb, var(--color-warning) 15%, transparent)" }
                        }
                      >
                        {g.achieved ? "Achieved" : "Not Yet"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 min-w-64">
                      <Input
                        value={g.note}
                        placeholder="Notes..."
                        onChange={(e) => {
                          const next = goalsReflection.map((gg, ii) => (ii === i ? { ...gg, note: e.target.value } : gg));
                          setGoalsReflection(next);
                          set("goals_reflection", next);
                        }}
                        {...fieldFocusHandlers("goals_reflection")}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {kpaGroups.map((group) => (
        <Card key={group.title} title={`${group.title} - Rolling Averages`}>
          <p className="mb-3 text-xs text-muted">
            Auto-computed as a weighted average of the weekly ratings in each window (ties round down) - click a dot
            to override it.
          </p>
          <div className="flex flex-col divide-y divide-border/60">
            {group.fields.map((field) => (
              <div key={field.key} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="max-w-xl">
                  <div className="text-sm font-bold text-foreground">{field.label}</div>
                  {field.sublabel && <div className="mt-0.5 text-xs text-muted">{field.sublabel}</div>}
                </div>
                <div className="flex flex-shrink-0 items-center gap-1.5">
                  {windows.map((w, i) => {
                    const cellKey = `${field.key}:${w.key}`;
                    const rating = kpaRollups[field.key]?.[w.key] ?? null;
                    const color = rating ? RATING_COLOR[rating] : undefined;
                    return (
                      <div key={w.key} className="relative flex items-center">
                        {i > 0 && <span className="mr-1.5 h-px w-3 bg-border" aria-hidden />}
                        <button
                          type="button"
                          title={`${w.label}${rating ? ` - ${KPA_RATING_LABELS[rating]}` : ""}`}
                          onClick={() => setOpenKey(openKey === cellKey ? null : cellKey)}
                          className={`h-3.5 w-3.5 cursor-pointer rounded-full border-2 transition-transform hover:scale-125 ${!rating ? "border-dashed" : ""}`}
                          style={{ backgroundColor: color ?? "transparent", borderColor: color ?? "var(--color-border)" }}
                        />
                        {openKey === cellKey && (
                          <div className="absolute right-0 top-6 z-10 flex gap-1 rounded-lg border border-border bg-surface-raised p-1.5 shadow-lg">
                            {KPA_RATINGS.map((r) => (
                              <button
                                key={r}
                                type="button"
                                title={KPA_RATING_LABELS[r]}
                                onClick={() => {
                                  updateKpaRating(field.key, w.key, r);
                                  setOpenKey(null);
                                }}
                                className="h-5 w-5 rounded-full border-2 hover:scale-110"
                                style={{
                                  backgroundColor: rating === r ? RATING_COLOR[r] : "transparent",
                                  borderColor: RATING_COLOR[r],
                                }}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {previousReview &&
                    (() => {
                      const prev = previousReview.kpaRollups[field.key]?.["6mth"] ?? null;
                      if (!prev) return null;
                      // Dot only, no "improved/same/declined" text — that text
                      // compares the 6mth window specifically, but sits next
                      // to whichever window dot was just clicked, so it read
                      // as stuck/wrong whenever someone overrode a different
                      // window. Hover for the actual last-review rating.
                      return (
                        <span
                          className="ml-1.5 flex items-center border-l border-border pl-2.5"
                          title={`Last review (${formatWeekLabel(previousReview.reviewDate)}), 6-month rating: ${KPA_RATING_LABELS[prev]}`}
                        >
                          <span className="h-2.5 w-2.5 rounded-full border-2" style={{ backgroundColor: RATING_COLOR[prev], borderColor: RATING_COLOR[prev] }} />
                        </span>
                      );
                    })()}
                </div>
                </div>
                <Input
                  value={kpaNotes[field.key] ?? ""}
                  onChange={(e) => updateKpaNote(field.key, e.target.value)}
                  {...fieldFocusHandlers("kpa_notes")}
                  className="text-xs"
                />
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-4 border-t border-border/60 pt-3 text-[11px] text-muted">
            {KPA_RATINGS.map((r) => (
              <span key={r} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: RATING_COLOR[r] }} />
                {KPA_RATING_LABELS[r]}
              </span>
            ))}
            {previousReview && (
              <span className="flex items-center gap-1.5 border-l border-border pl-4">
                <span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: "var(--color-muted)" }} />
                Last review ({formatWeekLabel(previousReview.reviewDate)})
              </span>
            )}
          </div>
        </Card>
      ))}

      <Card title="KPI Scorecard - Rolling Averages">
        {previousReview && (
          <p className="mb-3 text-xs text-muted">
            &quot;vs Last Review&quot; compares this review&apos;s 6-month figure against the provider&apos;s review on{" "}
            {formatWeekLabel(previousReview.reviewDate)} - how they&apos;ve actually gone since last time, not the
            weekly trend within this one review.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="py-2 pr-3 font-medium">KPI</th>
                <th className="py-2 px-3 font-medium">Trend</th>
                {previousReview && <th className="py-2 px-3 font-medium whitespace-nowrap">vs Last Review</th>}
                {windows.map((w) => (
                  <th key={w.key} className="py-2 px-3 text-right font-medium whitespace-nowrap">
                    {w.label}
                  </th>
                ))}
                <th className="py-2 pl-3 font-medium">Comment</th>
              </tr>
            </thead>
            <tbody>
              {metricFields.map((field) => {
                const target = targets[field.key];
                const prevValue = previousReview?.kpiRollups[field.key]?.["6mth"] ?? null;
                return (
                  <tr key={field.key} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-3 text-foreground">{field.label}</td>
                    <td className="py-2 px-3">
                      <TrendDelta values={sparklineValues(field.key)} betterWhen={field.betterWhen} type={field.type} decimals={field.decimals} />
                    </td>
                    {previousReview && (
                      <td className="py-2 px-3">
                        {prevValue !== null ? (
                          <TrendDelta
                            values={[prevValue, review.kpi_rollups[field.key]?.["6mth"] ?? null]}
                            betterWhen={field.betterWhen}
                            type={field.type}
                            decimals={field.decimals}
                            showPrevious
                          />
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                    )}
                    {windows.map((w) => {
                      const value = review.kpi_rollups[field.key]?.[w.key] ?? null;
                      const color = targetColor(value, target, field.betterWhen);
                      return (
                        <td key={w.key} className="py-2 px-3 text-right whitespace-nowrap">
                          <span className={color ? "font-medium" : "text-muted"} style={color ? { color } : undefined}>
                            {value === null ? "—" : formatValue(value, field.type, field.decimals)}
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-1.5 pl-3 min-w-48">
                      <Input
                        value={kpiNotes[field.key] ?? ""}
                        onChange={(e) => updateKpiNote(field.key, e.target.value)}
                        {...fieldFocusHandlers("kpi_notes")}
                        className="text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {kpiFieldsWithTargets.length > 0 && (
        <Card title="KPI Progress vs Target">
          <p className="mb-3 text-xs text-muted">Same numbers as the table above, shown against target - the {windows[0].label.toLowerCase()} window.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {kpiFieldsWithTargets.map((field) => (
              <KpiProgressBar
                key={field.key}
                label={field.label}
                value={review.kpi_rollups[field.key]?.[windows[0].key] ?? null}
                target={targets[field.key] as number}
                betterWhen={field.betterWhen}
                format={field.type === "boolean" || field.type === "rating" ? "number" : field.type}
                decimals={field.decimals}
              />
            ))}
          </div>
        </Card>
      )}

      {specialtyFields.length > 0 && (
        <Card title="Specialty KPIs - Rolling Averages" className="border-2 border-accent-secondary/50 bg-accent-secondary/[0.05]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-accent-secondary/25 text-left text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3 font-medium">Metric</th>
                  <th className="py-2 px-3 font-medium">Trend</th>
                  {previousReview && <th className="py-2 px-3 font-medium whitespace-nowrap">vs Last Review</th>}
                  {windows.map((w) => (
                    <th key={w.key} className="py-2 px-3 text-right font-medium whitespace-nowrap">
                      {w.label}
                    </th>
                  ))}
                  <th className="py-2 pl-3 font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {specialtyFields.map((field) => {
                  const target = provider.targets[field.key];
                  const specialtyType = field.type === "boolean" ? "number" : field.type;
                  const prevValue = previousReview?.kpiRollups[field.key]?.["6mth"] ?? null;
                  return (
                    <tr key={field.key} className="border-b border-accent-secondary/15 last:border-0">
                      <td className="py-2 pr-3 text-foreground">{field.label}</td>
                      <td className="py-2 px-3">
                        <TrendDelta values={sparklineValues(field.key)} betterWhen="higher" type={specialtyType} />
                      </td>
                      {previousReview && (
                        <td className="py-2 px-3">
                          {prevValue !== null ? (
                            <TrendDelta
                              values={[prevValue, review.kpi_rollups[field.key]?.["6mth"] ?? null]}
                              betterWhen="higher"
                              type={specialtyType}
                              showPrevious
                            />
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                      )}
                      {windows.map((w) => {
                        const value = review.kpi_rollups[field.key]?.[w.key] ?? null;
                        const color = targetColor(value, target, "higher");
                        return (
                          <td key={w.key} className="py-2 px-3 text-right whitespace-nowrap">
                            <span className={color ? "font-medium" : "text-muted"} style={color ? { color } : undefined}>
                              {value === null ? "—" : formatValue(value, field.type === "boolean" ? "number" : field.type)}
                            </span>
                          </td>
                        );
                      })}
                      <td className="py-1.5 pl-3 min-w-48">
                        <Input
                          value={kpiNotes[field.key] ?? ""}
                            onChange={(e) => updateKpiNote(field.key, e.target.value)}
                          {...fieldFocusHandlers("kpi_notes")}
                          className="text-xs"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {hasBonusSummary && (
        <Card title="Bonus &amp; Growth" className="border-2 border-amber-400/60 bg-amber-400/[0.06] dark:border-amber-300/40 dark:bg-amber-300/[0.05]">
          {annualTurnoverTarget !== null && cumulativeTurnover !== null && (
            <div className="mb-5 rounded-xl border border-amber-400/40 bg-surface p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Annual Turnover Target</div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-3xl font-extrabold tabular-nums text-foreground">
                      {formatValue(cumulativeTurnover, "currency")}
                    </span>
                    <span className="text-sm font-medium text-muted">of {formatValue(annualTurnoverTarget, "currency")}</span>
                  </div>
                </div>
                {bonusPacingPct !== null && (
                  <span
                    className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
                    style={
                      bonusOnTrack
                        ? { color: "var(--color-success)", backgroundColor: "color-mix(in srgb, var(--color-success) 15%, transparent)" }
                        : { color: "var(--color-danger)", backgroundColor: "color-mix(in srgb, var(--color-danger) 15%, transparent)" }
                    }
                  >
                    {bonusOnTrack ? "✓ On Track" : "⚠ Behind Pace"} - {bonusPacingPct.toFixed(0)}% of schedule
                  </span>
                )}
              </div>
              <div className="relative h-5 w-full overflow-hidden rounded-full bg-surface-raised">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${annualProgressPct ?? 0}%`,
                    backgroundColor: bonusOnTrack ? "var(--color-success)" : "var(--color-danger)",
                  }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                <span className="font-medium text-muted">
                  {annualProgressPct !== null ? `${annualProgressPct.toFixed(0)}% of annual target` : ""}
                </span>
                {bonusTurnoverGap !== null && (
                  <span className="font-semibold" style={{ color: bonusTurnoverGap >= 0 ? "var(--color-success)" : "var(--color-danger)" }}>
                    {bonusTurnoverGap >= 0 ? "+" : "−"}
                    {formatValue(Math.abs(bonusTurnoverGap), "currency")} {bonusTurnoverGap >= 0 ? "ahead of" : "behind"} pace-to-date
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="mb-4 flex flex-wrap gap-6">
            {annualTurnoverTarget === null && (
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted">Cumulative Turnover</div>
                <div className="text-lg font-semibold text-foreground">
                  {formatValue(bonusSummary.cumulative_turnover as number, "currency")}
                </div>
              </div>
            )}
            {typeof bonusSummary.base_target_cumulative === "number" && (
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted">Base Target (to date)</div>
                <div className="text-lg font-semibold text-foreground">
                  {formatValue(bonusSummary.base_target_cumulative as number, "currency")}
                </div>
              </div>
            )}
            {bonusPacingPct !== null && annualTurnoverTarget === null && (
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted">Turnover Pacing</div>
                <div
                  className="text-lg font-semibold"
                  style={{ color: bonusOnTrack ? "var(--color-success)" : "var(--color-danger)" }}
                >
                  {bonusPacingPct.toFixed(1)}%
                </div>
              </div>
            )}
            {bonusSummary.bonus_metric_label != null && (
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted">{String(bonusSummary.bonus_metric_label)}</div>
                <div className="text-lg font-semibold text-foreground">
                  {bonusSummary.bonus_metric_value == null
                    ? "—"
                    : bonusSummary.bonus_metric_target != null
                      ? `${bonusSummary.bonus_metric_value} / ${bonusSummary.bonus_metric_target}`
                      : String(bonusSummary.bonus_metric_value)}
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-amber-400/30 pt-4">
            <p className="mb-3 text-xs text-muted">
              Reference numbers only - confirm against the actual bonus formula before deciding. This isn&apos;t computed
              automatically.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted">Bonus Achieved?</span>
                <select
                  value={(bonusSummary.achieved as string) ?? ""}
                  onChange={(e) => updateBonusSummary({ achieved: e.target.value || null })}
                  {...fieldFocusHandlers("bonus_summary")}
                  className="rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm text-foreground"
                >
                  <option value="">Not decided yet</option>
                  <option value="yes">Yes</option>
                  <option value="partial">Partial</option>
                  <option value="no">No</option>
                </select>
              </label>
              <div className="flex-1">
                <Textarea
                  value={(bonusSummary.notes as string) ?? ""}
                  placeholder="Notes on the bonus decision..."
                  onChange={(e) => updateBonusSummary({ notes: e.target.value })}
                  {...fieldFocusHandlers("bonus_summary")}
                />
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card title="3 Things They're Proud Of">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {proudOf.map((v, i) => (
            <Textarea
              key={i}
              value={v}
              placeholder={`#${i + 1}`}
              onChange={(e) => {
                const next = proudOf.map((x, ii) => (ii === i ? e.target.value : x));
                setProudOf(next);
                set("proud_of", next);
              }}
              {...fieldFocusHandlers("proud_of")}
            />
          ))}
        </div>
      </Card>

      <Card title="Areas for Growth">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {areasForGrowth.map((v, i) => (
            <Textarea
              key={i}
              value={v}
              placeholder={`#${i + 1}`}
              onChange={(e) => {
                const next = areasForGrowth.map((x, ii) => (ii === i ? e.target.value : x));
                setAreasForGrowth(next);
                set("areas_for_growth", next);
              }}
              {...fieldFocusHandlers("areas_for_growth")}
            />
          ))}
        </div>
      </Card>

      <Card title="New Performance Review Goals">
        <p className="mb-4 text-xs text-muted">
          These carry over to {provider.name.split(" ")[0]}&apos;s weekly Goals card (all starting &quot;Not
          Started&quot;) when the review is completed - every goal set here also stays on this review record
          regardless.
        </p>
        {(["short_term", "long_term"] as const).map((term) => (
          <div key={term} className={term === "long_term" ? "mt-5 border-t border-border pt-5" : ""}>
            <div className="mb-2.5 text-xs font-semibold text-foreground">{term === "short_term" ? "Short Term" : "Long Term"}</div>
            <div className="flex flex-col gap-3">
              {newGoals[term].map((g, i) => (
                <div key={i} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Input
                    value={g.text}
                    placeholder="Goal"
                    onChange={(e) => {
                      const list = newGoals[term].map((x, ii) => (ii === i ? { ...x, text: e.target.value } : x));
                      const next = { ...newGoals, [term]: list };
                      setNewGoals(next);
                      set("new_goals", next);
                    }}
                    {...fieldFocusHandlers("new_goals")}
                  />
                  <Input
                    value={g.how}
                    placeholder="How will they achieve this?"
                    onChange={(e) => {
                      const list = newGoals[term].map((x, ii) => (ii === i ? { ...x, how: e.target.value } : x));
                      const next = { ...newGoals, [term]: list };
                      setNewGoals(next);
                      set("new_goals", next);
                    }}
                    {...fieldFocusHandlers("new_goals")}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </Card>

      <Card title="Other Items to Discuss">
        <Textarea
          value={otherNotes}
          placeholder="Anything else raised in the meeting..."
          onChange={(e) => {
            setOtherNotes(e.target.value);
            set("other_notes", e.target.value);
          }}
          {...fieldFocusHandlers("other_notes")}
        />
      </Card>

      {history.length > 0 && (
        <Card title="Review History">
          <div className="flex flex-col">
            {history.map((h) => (
              <Link
                key={h.id}
                href={`/reviews/${h.id}`}
                className="flex items-center justify-between gap-3 border-b border-border/60 py-2.5 text-sm last:border-0 hover:text-accent"
              >
                <span className="font-medium">{formatWeekLabel(h.reviewDate)}</span>
                <span className="text-xs text-muted">{h.completedAt ? "Completed" : "In Progress"}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
