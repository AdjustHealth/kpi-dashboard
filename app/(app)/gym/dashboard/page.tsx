import Link from "next/link";
import { PageHeader } from "@/components/nav/PageHeader";
import { CoachBadge, PROGRAM_TRACKER_COACH_COLORS } from "@/components/programTracker/badges";
import { createClient } from "@/lib/supabase/server";
import { createProgramTrackerAdminClient } from "@/lib/programTracker/supabaseAdmin";
import { recentSnapshots, recordGymSnapshot, type GymSnapshot } from "@/lib/programTracker/snapshots";
import { attentionGroups, gymCounts, isDueSoon, isOverdue, isPaidType, whenLabel, withLiveDueStatus } from "@/lib/programTracker/summary";
import { Member, PROGRAM_TRACKER_COACHES, PROGRAM_TRACKER_TYPES } from "@/lib/programTracker/types";
import { requireSection } from "@/lib/auth/access";

/** Colours for the membership mix bar: paying types bright, non-paying types greyed. */
const TYPE_COLORS: Record<string, string> = {
  Rehab: "#a6e22e",
  Performance: "#34d399",
  "Third Party": "#22a6b3",
  "Move Strong": "#3b82f6",
  Youth: "#8b5cf6",
  Online: "#3a4356",
  Sponsored: "#2c3345",
  "Youth Sponsored": "#262c3b",
  Other: "#1f2533",
};

function Trend({ snapshots }: { snapshots: GymSnapshot[] }) {
  if (snapshots.length < 2) {
    return <p className="text-xs text-muted">The trend line fills in week by week from now on. Each week&apos;s paid count is saved automatically.</p>;
  }
  const values = snapshots.map((s) => s.paid);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const w = 300;
  const h = 80;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (w - 8) + 4, h - 6 - ((v - min) / span) * (h - 12)]);
  const last = pts[pts.length - 1];
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full" role="img" aria-label={`Paid members over the last ${values.length} weeks, from ${values[0]} to ${values[values.length - 1]}`}>
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => p.join(",")).join(" ")} />
        <circle cx={last[0]} cy={last[1]} r={4} fill="var(--accent)" />
      </svg>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>
          {values.length} weeks ago · {values[0]}
        </span>
        <span>This week · {values[values.length - 1]}</span>
      </div>
    </div>
  );
}

function StatTile({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-5 py-4">
      <span className="text-sm text-muted">{label}</span>
      <span className="font-display text-4xl font-bold leading-none" style={{ color }}>
        {value}
      </span>
    </div>
  );
}

function dotColor(m: Member): string {
  if (isOverdue(m)) return "var(--danger)";
  if (isDueSoon(m)) return "var(--warning)";
  return "var(--muted)";
}

export default async function GymDashboardPage() {
  await requireSection("adjust_gym");
  const supabase = await createClient();
  let data: Member[] | null = null;
  let error: { message: string } | null = null;
  try {
    const res = await createProgramTrackerAdminClient().from("members").select("*");
    data = res.data as unknown as Member[] | null;
    error = res.error;
  } catch (e) {
    error = { message: e instanceof Error ? e.message : "Unknown error" };
  }
  if (error) {
    return (
      <>
        <PageHeader title="Gym overview" showWeekSelector={false} />
        <div className="p-8">
          <p className="text-sm text-danger">Could not load members: {error.message}</p>
        </div>
      </>
    );
  }

  const members = withLiveDueStatus((data ?? []) as Member[]);
  const counts = gymCounts(members);
  await recordGymSnapshot(counts);
  const snapshots = await recentSnapshots(supabase, 12);
  const lastWeek = snapshots.length >= 2 ? snapshots[snapshots.length - 2] : null;
  const delta = lastWeek ? counts.paid - lastWeek.paid : null;

  const groups = attentionGroups(members);
  const attention = [...groups.overdue, ...groups.dueSoon, ...groups.holdsEnding];
  const shown = attention.slice(0, 8);

  const typeRows = [...PROGRAM_TRACKER_TYPES, "Other"]
    .map((t) => ({ type: t, n: counts.activeByType[t] ?? 0, paid: isPaidType(t) }))
    .filter((r) => r.n > 0);
  const paidTypes = typeRows.filter((r) => r.paid);
  const unpaidTypes = typeRows.filter((r) => !r.paid);
  const unpaidTotal = unpaidTypes.reduce((s, r) => s + r.n, 0);

  const coachRows = PROGRAM_TRACKER_COACHES.map((c) => {
    const mine = members.filter((m) => m.coach === c);
    return {
      coach: c,
      active: gymCounts(mine).active,
      due: mine.filter(isDueSoon).length,
      overdue: mine.filter(isOverdue).length,
    };
  });
  const maxActive = Math.max(1, ...coachRows.map((r) => r.active));

  return (
    <>
      <PageHeader title="Gym overview" showWeekSelector={false} />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4 sm:p-8">
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-4 rounded-2xl border border-accent/30 bg-gradient-to-br from-accent/10 via-surface to-surface p-6 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">Paid members</div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display text-8xl font-bold leading-[0.85] text-foreground">{counts.paid}</span>
                  {delta !== null && (
                    <span
                      className={`rounded-full px-2.5 py-1 text-sm font-semibold ${
                        delta > 0 ? "bg-accent/15 text-accent" : delta < 0 ? "bg-danger/15 text-danger" : "bg-surface-raised text-muted"
                      }`}
                    >
                      {delta > 0 ? `▲ ${delta}` : delta < 0 ? `▼ ${-delta}` : "No change"} vs last week
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted">Active members on a paying membership. Live, and saved each week for the trend.</p>
              </div>
              <div className="w-full max-w-sm flex-1 sm:min-w-[260px]">
                <Trend snapshots={snapshots} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {paidTypes.map((r) => (
                <span key={r.type} className="rounded-lg bg-surface-raised px-3 py-2 text-sm">
                  <span className="text-muted">{r.type}</span> <b className="ml-1">{r.n}</b>
                </span>
              ))}
              {unpaidTotal > 0 && (
                <span className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted">
                  Not paying: {unpaidTypes.map((r) => `${r.type} ${r.n}`).join(" · ")}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 lg:grid-cols-1">
            <StatTile label="Active" value={counts.active} color="var(--success)" />
            <StatTile label="On hold" value={counts.onHold} />
            <StatTile label="On tracker" value={members.length} />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold">Needs programming</h2>
              <div className="flex gap-1.5 text-xs font-semibold">
                <span className="rounded-full bg-danger/15 px-2.5 py-1 text-danger">{groups.overdue.length} overdue</span>
                <span className="rounded-full bg-warning/15 px-2.5 py-1 text-warning">{groups.dueSoon.length} due by Mon</span>
                {groups.holdsEnding.length > 0 && (
                  <span className="rounded-full bg-surface-raised px-2.5 py-1 text-muted">{groups.holdsEnding.length} holds ending</span>
                )}
              </div>
            </div>
            {shown.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted">Nothing overdue or due by Monday. Nice.</p>
            ) : (
              <ul>
                {shown.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 border-b border-border/60 px-5 py-3 last:border-0">
                    <span className="h-2 w-2 flex-none rounded-full" style={{ background: dotColor(m) }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{m.name}</div>
                      <div className="text-xs text-muted">
                        {m.coach ?? "No coach"} · {m.type ?? "No type"}
                      </div>
                    </div>
                    <span className="whitespace-nowrap text-sm font-semibold" style={{ color: dotColor(m) }}>
                      {whenLabel(m)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-4 border-t border-border px-5 py-3 text-sm font-semibold">
              <Link href="/gym/mine" className="text-accent hover:underline">
                Open my list →
              </Link>
              {attention.length > shown.length && (
                <Link href="/gym?view=attention" className="text-muted hover:text-foreground">
                  See all {attention.length}
                </Link>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold">Coach workload</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted">
                    <th scope="col" className="px-5 py-3 font-medium">
                      Coach
                    </th>
                    <th scope="col" className="px-5 py-3 font-medium">
                      Active members
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">
                      Due by Mon
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">
                      Overdue
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {coachRows.map((r) => (
                    <tr key={r.coach} className="border-b border-border/60 last:border-0">
                      <th scope="row" className="px-5 py-3 font-normal">
                        <CoachBadge coach={r.coach} />
                      </th>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-full max-w-40 rounded bg-surface-raised">
                            <div className="h-2 rounded" style={{ width: `${(r.active / maxActive) * 100}%`, background: PROGRAM_TRACKER_COACH_COLORS[r.coach] }} />
                          </div>
                          <span className="w-6 text-right tabular-nums">{r.active}</span>
                        </div>
                      </td>
                      <td className={`px-5 py-3 text-right tabular-nums ${r.due ? "font-semibold text-warning" : "text-muted"}`}>{r.due}</td>
                      <td className={`px-5 py-3 text-right tabular-nums ${r.overdue ? "font-semibold text-danger" : "text-muted"}`}>{r.overdue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="text-base font-semibold">Membership mix (active)</h2>
            <span className="text-sm text-muted">
              {counts.paid} paying · {unpaidTotal} not paying
            </span>
          </div>
          <div
            className="flex h-3.5 gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label={typeRows.map((r) => `${r.type} ${r.n}`).join(", ")}
          >
            {typeRows.map((r) => (
              <div key={r.type} style={{ flex: r.n, background: TYPE_COLORS[r.type] ?? TYPE_COLORS.Other }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {typeRows.map((r) => (
              <span key={r.type} className={r.paid ? "text-foreground/85" : "text-muted"}>
                <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: TYPE_COLORS[r.type] ?? TYPE_COLORS.Other }} aria-hidden />
                {r.type} {r.n}
              </span>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
