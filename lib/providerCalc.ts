/**
 * Provider bonus / turnover-pacing engine.
 *
 * Derived from the Adjust Health senior-physio meeting spreadsheet
 * (Sam Johnson / Marcio dos Santos sheets). The three calculations below —
 * weekly base target, cumulative turnover, and turnover pacing % — are
 * verified against that sheet's real numbers in
 * tests/providerCalc.test.ts (Sam week 1-2: pacing 101.3% at week 2).
 *
 * The sheet's "Bonus" and "T1-T4" columns could not be reverse-engineered
 * with confidence from the rendered values alone (no access to the
 * underlying formulas), so this module does NOT compute a "tier reached"
 * verdict — that would risk silently misrepresenting numbers tied to staff
 * bonus pay. Instead, T1-T4 thresholds are surfaced as configured targets
 * (providers.targets.bonus_tiers) for the directors to compare against the
 * specialty metric themselves. Confirm the exact bonus formula with the
 * business before automating it.
 */

export interface BonusTiers {
  t1?: number;
  t2?: number;
  t3?: number;
  t4?: number;
}

export interface ProviderTargets {
  annual_turnover_target?: number;
  working_weeks?: number;
  bonus_tiers?: BonusTiers;
  /** Week-ending date (YYYY-MM-DD) this provider started as a senior physio — cumulative turnover only counts weeks from here forward. */
  senior_since?: string;
  /**
   * A flat dollar amount to add to every week's turnover for the Bonus &
   * Growth tracker, on top of whatever's typed into the weekly KPI
   * Scorecard — recurring revenue that never shows up in that raw number
   * at all (e.g. Sam Johnston's gym supervision sessions: $109/hr x 2hrs
   * = $218/week, starting the week he became senior). Deliberately never
   * written back into the Scorecard's own stored metrics.turnover — that
   * field is a direct, editable weekly input admin re-types from the
   * Nookal billing report, and baking a standing addition into it would
   * double it up the moment that cell's next edit re-saves the enriched
   * number as if it were the raw one.
   */
  weekly_turnover_addition?: number;
  /**
   * One-off extra dollar amounts for specific weeks, keyed by week_ending
   * (YYYY-MM-DD), stacked on top of weekly_turnover_addition for that week
   * only — e.g. Sam Johnston covering an extra 2hrs of gym supervision one
   * particular week ($218 on top of his standing $218). Never touches any
   * other week, and never written back into the Scorecard's own stored
   * metrics.turnover, same reasoning as weekly_turnover_addition above.
   */
  weekly_turnover_one_off?: Record<string, number>;
  [key: string]: unknown;
}

/** Weekly slice of the base annual target (annual_turnover_target / working_weeks). */
export function weeklyBaseTarget(targets: ProviderTargets): number | null {
  const { annual_turnover_target, working_weeks } = targets;
  if (!annual_turnover_target || !working_weeks) return null;
  return annual_turnover_target / working_weeks;
}

/**
 * Applies a provider's weekly_turnover_addition and any weekly_turnover_
 * one_off (see ProviderTargets) on top of their raw weekly turnover, for
 * every week the caller passes in — the caller is responsible for already
 * having scoped that list to senior_since onward. `weekEndings` must line
 * up 1:1 with `weeklyTurnover` (same week, same index) so a one-off can be
 * matched to its exact week. A week with no turnover entered still gets
 * its addition/one-off on its own (it's real recurring/one-off revenue
 * regardless of whether that week's other billing was ever typed in),
 * rather than staying null.
 */
export function turnoverWithAddition(
  weeklyTurnover: (number | null)[],
  weekEndings: string[],
  addition: number | undefined,
  oneOffs?: Record<string, number>
): (number | null)[] {
  return weeklyTurnover.map((v, i) => {
    const extra = (addition ?? 0) + (oneOffs?.[weekEndings[i]] ?? 0);
    if (!extra) return v;
    return v === null ? extra : v + extra;
  });
}

/** Running cumulative sum of weekly turnover, oldest first (missing weeks contribute 0). */
export function cumulativeTurnoverSeries(weeklyTurnover: (number | null)[]): number[] {
  let running = 0;
  return weeklyTurnover.map((v) => {
    running += v ?? 0;
    return running;
  });
}

/** Cumulative base target line: weeklyBaseTarget * week number (1-indexed), oldest first. */
export function baseTargetSeries(targets: ProviderTargets, weekCount: number): (number | null)[] {
  const base = weeklyBaseTarget(targets);
  return Array.from({ length: weekCount }, (_, i) => (base === null ? null : base * (i + 1)));
}

/** Cumulative turnover as a % of the cumulative base target for that week. */
export function turnoverPacingPct(cumulativeTurnover: number, baseTarget: number | null): number | null {
  if (baseTarget === null || baseTarget === 0) return null;
  return (cumulativeTurnover / baseTarget) * 100;
}

/**
 * Compounding trend line seeded at `seed`, growing by `weeklyGrowthRate`
 * each week, rounded to 2dp at every step (matches the sheet's "JBV Trend"
 * column, which compounds on its own previous rounded value rather than on
 * the unrounded exponential — verified against Sam's week 1-5 values).
 */
export function compoundingTrendSeries(
  seed: number,
  weeklyGrowthRate: number,
  weekCount: number
): number[] {
  const series: number[] = [];
  let value = seed;
  for (let i = 0; i < weekCount; i++) {
    if (i === 0) {
      value = round2(seed);
    } else {
      value = round2(value * (1 + weeklyGrowthRate));
    }
    series.push(value);
  }
  return series;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface SpecialtyMetricLike {
  key: string;
  type: string;
  source?: "manual" | "calc";
}

/**
 * A provider's "calc"-source specialty metric (e.g. Marcio's Headache Total)
 * is the sum of that SAME specialty's manual number/currency metrics (e.g.
 * Headache Init + Headache Sub) — grouped by key prefix (the calc field's
 * own key minus its "_total" suffix), not a sum of every manual metric in
 * the whole array. A provider covering two unrelated specialties (e.g. Nick
 * Baxter: hydro + vestibular) needs this — summing everything used to blend
 * both specialties into one number for each (confirmed bug: his vestib_total
 * would have included hydro's count and vice versa). Percent-type metrics
 * are never summed. Returns { [calcKey]: total } for every calc metric
 * found.
 */
export function computeSpecialtyCalcMetrics(
  specialtyMetrics: SpecialtyMetricLike[],
  values: Record<string, unknown>
): Record<string, number> {
  const manualFields = specialtyMetrics.filter((m) => m.source !== "calc" && (m.type === "number" || m.type === "currency"));

  const result: Record<string, number> = {};
  for (const m of specialtyMetrics) {
    if (m.source !== "calc") continue;
    const prefix = m.key.replace(/_total$/, "");
    result[m.key] = manualFields
      .filter((mm) => mm.key.startsWith(`${prefix}_`))
      .reduce((sum, mm) => {
        const v = values[mm.key];
        return sum + (typeof v === "number" ? v : 0);
      }, 0);
  }
  return result;
}
