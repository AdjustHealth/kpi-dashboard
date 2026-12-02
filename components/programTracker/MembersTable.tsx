"use client";

import { CSSProperties, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Field";
import { ColorKpiTile, KPI_ICON_PATHS } from "@/components/ui/ColorKpiTile";
import { Member } from "@/lib/programTracker/types";
import { fmtDate, holdEndOf, effectiveStatus } from "@/lib/programTracker/date";
import { MemberModal } from "@/components/programTracker/MemberModal";
import { CoachBadge, TypeBadge, dueStatusTone } from "@/components/programTracker/badges";

/** Same urgency read as the due_status Badge, as a subtle full-row tint — an
 * overdue member should be scannable at a glance down the whole table, not
 * just from a small pill in one column. */
function rowTint(dueStatus: string | null): CSSProperties | undefined {
  if (dueStatus === "OVERDUE" || dueStatus === "Hold overdue") {
    return { backgroundColor: "color-mix(in srgb, var(--color-danger) 7%, transparent)" };
  }
  if (dueStatus === "Due this week" || dueStatus === "Hold ending soon") {
    return { backgroundColor: "color-mix(in srgb, var(--color-warning) 7%, transparent)" };
  }
  return undefined;
}

const FILTERS = ["All", "OVERDUE", "Due this week", "Upcoming", "On hold"] as const;
type Filter = (typeof FILTERS)[number];

type SortCol = "name" | "coach" | "type" | "status" | "next_due" | "due_status";
const DUE_STATUS_ORDER: Record<string, number> = { OVERDUE: 0, "Hold overdue": 0, "Due this week": 1, "Hold ending soon": 1, Upcoming: 2, "On hold": 3, "": 4 };
const SORT_COLS: { key: SortCol; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "coach", label: "Coach" },
  { key: "type", label: "Type" },
  { key: "status", label: "Status" },
  { key: "next_due", label: "Next due" },
  { key: "due_status", label: "Due status" },
];

export function MembersTable({ initialMembers, coach }: { initialMembers: Member[]; /** Scopes this table to one coach (My List) — refresh() must re-request the same scope, or an edit/mark-done here silently widens back out to every member. */ coach?: string }) {
  const [members, setMembers] = useState(initialMembers);
  // Defaults to "Due this week" rather than "All" — opening My List or All
  // Members should immediately answer "what's due", not require an extra
  // click every time (e.g. every Monday morning) before it does.
  const [filter, setFilter] = useState<Filter>("Due this week");
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<SortCol>("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);

  function toggleSort(col: SortCol) {
    if (sortCol === col) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortCol(col);
      setSortDir(1);
    }
  }
  const [editing, setEditing] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  /** Same headline definitions as the Adjust Gym Dashboard's own KPI tiles
   * (app/(app)/gym/dashboard/page.tsx) — status-based, not the due_status
   * filter-pill buckets below, so "Active" here means the same thing it
   * does everywhere else in the app. */
  const summary = useMemo(
    () => ({
      active: members.filter((m) => effectiveStatus(m) === "Active").length,
      onHold: members.filter((m) => effectiveStatus(m) === "Hold").length,
      overdue: members.filter((m) => m.due_status === "OVERDUE" || m.due_status === "Hold overdue").length,
      dueThisWeek: members.filter((m) => m.due_status === "Due this week" || m.due_status === "Hold ending soon").length,
    }),
    [members]
  );

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { All: members.length, OVERDUE: 0, "Due this week": 0, Upcoming: 0, "On hold": 0 };
    for (const m of members) {
      if (m.due_status === "OVERDUE" || m.due_status === "Hold overdue") c.OVERDUE++;
      else if (m.due_status === "Due this week" || m.due_status === "Hold ending soon") c["Due this week"]++;
      else if (m.due_status === "Upcoming") c.Upcoming++;
      else if (m.due_status === "On hold") c["On hold"]++;
    }
    return c;
  }, [members]);

  const rows = useMemo(() => {
    const sl = search.trim().toLowerCase();
    return members
      .filter((m) => {
        if (filter === "OVERDUE" && !(m.due_status === "OVERDUE" || m.due_status === "Hold overdue")) return false;
        if (filter === "Due this week" && !(m.due_status === "Due this week" || m.due_status === "Hold ending soon")) return false;
        if (filter === "Upcoming" && m.due_status !== "Upcoming") return false;
        if (filter === "On hold" && m.due_status !== "On hold") return false;
        if (sl && !`${m.name} ${m.coach ?? ""} ${m.notes ?? ""}`.toLowerCase().includes(sl)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortCol === "due_status") {
          const av = DUE_STATUS_ORDER[a.due_status ?? ""] ?? 4;
          const bv = DUE_STATUS_ORDER[b.due_status ?? ""] ?? 4;
          return (av - bv) * sortDir || a.name.localeCompare(b.name);
        }
        if (sortCol === "next_due") {
          const av = a.next_due ?? "";
          const bv = b.next_due ?? "";
          return (av < bv ? -1 : av > bv ? 1 : 0) * sortDir;
        }
        return (a[sortCol] ?? "").toString().localeCompare((b[sortCol] ?? "").toString()) * sortDir;
      });
  }, [members, filter, search, sortCol, sortDir]);

  async function refresh() {
    const url = coach ? `/api/program-tracker/members?coach=${encodeURIComponent(coach)}` : "/api/program-tracker/members";
    const res = await fetch(url);
    const json = await res.json();
    if (res.ok) setMembers(json.data);
  }

  async function markDone(id: string) {
    setBusyId(id);
    const res = await fetch(`/api/program-tracker/members/${id}/block-done`, { method: "POST" });
    setBusyId(null);
    if (res.ok) await refresh();
    else {
      const json = await res.json().catch(() => ({}));
      alert(json.error || "Could not mark this block done.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <ColorKpiTile label="Active" value={summary.active} color="var(--success)" iconPath={KPI_ICON_PATHS.active} />
        <ColorKpiTile label="Overdue" value={summary.overdue} color="var(--danger)" iconPath={KPI_ICON_PATHS.overdue} />
        <ColorKpiTile label="Due This Week" value={summary.dueThisWeek} color="var(--warning)" iconPath={KPI_ICON_PATHS.dueWeek} />
        <ColorKpiTile label="On Hold" value={summary.onHold} color="var(--muted)" iconPath={KPI_ICON_PATHS.hold} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === f ? "border-accent/40 bg-accent/15 text-accent" : "border-border bg-surface-raised/60 text-muted hover:text-foreground"
              }`}
            >
              {f} ({counts[f]})
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Input placeholder="Search members…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
          <button onClick={() => setAdding(true)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent-secondary">
            + Add member
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-raised text-xs uppercase tracking-wide text-muted">
              {SORT_COLS.map((c) => (
                <th key={c.key} className="cursor-pointer select-none px-4 py-3 font-medium hover:text-foreground" onClick={() => toggleSort(c.key)}>
                  {c.label}
                  {sortCol === c.key && <span className="ml-1 text-accent">{sortDir === 1 ? "▲" : "▼"}</span>}
                </th>
              ))}
              <th className="px-4 py-3 font-medium">Notes</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="border-0 px-4 py-6">
                  <EmptyState message="No members match this filter." />
                </td>
              </tr>
            )}
            {rows.map((m) => {
              const isHold = effectiveStatus(m) === "Hold";
              const cellDate = isHold ? holdEndOf(m) : m.next_due;
              return (
                <tr
                  key={m.id}
                  onClick={() => setEditing(m)}
                  className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-raised/60"
                  style={rowTint(m.due_status)}
                >
                  <td className="px-4 py-3 font-medium text-foreground">{m.name}</td>
                  <td className="px-4 py-3">
                    <CoachBadge coach={m.coach} />
                  </td>
                  <td className="px-4 py-3">
                    <TypeBadge type={m.type} />
                  </td>
                  <td className="px-4 py-3 text-muted">{effectiveStatus(m) || "—"}</td>
                  <td className="px-4 py-3 text-muted">{fmtDate(cellDate)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={dueStatusTone(m.due_status)}>{m.due_status || "—"}</Badge>
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-3 text-muted" title={m.notes ?? undefined}>
                    {m.notes || ""}
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    {!isHold && (
                      <button
                        onClick={() => markDone(m.id)}
                        disabled={busyId === m.id}
                        className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:border-accent hover:text-accent disabled:opacity-50"
                      >
                        {busyId === m.id ? "…" : "✓ Done"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(editing || adding) && (
        <MemberModal
          member={editing}
          defaultCoach={coach}
          onClose={() => {
            setEditing(null);
            setAdding(false);
          }}
          onSaved={async () => {
            setEditing(null);
            setAdding(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
}
