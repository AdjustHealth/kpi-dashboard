"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Field";
import { ArchiveRow, Member, PROGRAM_TRACKER_COACHES } from "@/lib/programTracker/types";
import { effectiveStatus, fmtDate, holdEndOf } from "@/lib/programTracker/date";
import { isDueSoon, isHoldEnding, isOverdue, whenLabel } from "@/lib/programTracker/summary";
import { MemberModal } from "@/components/programTracker/MemberModal";
import { BlockBars } from "@/components/programTracker/MyWeek";
import { CoachBadge, TypeBadge, dueStatusTone } from "@/components/programTracker/badges";

export type MembersTab = "current" | "hold" | "cancelled" | "history";
export type MembersFilter = "all" | "attention" | "overdue" | "due" | "upcoming";

const FILTERS: { key: MembersFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "attention", label: "Needs programming" },
  { key: "overdue", label: "Overdue" },
  { key: "due", label: "Due by Mon" },
  { key: "upcoming", label: "Upcoming" },
];

function tone(m: Member): string {
  if (isOverdue(m)) return "var(--danger)";
  if (isDueSoon(m) || isHoldEnding(m)) return "var(--warning)";
  return "var(--accent)";
}

function matches(text: string, q: string) {
  return !q || text.toLowerCase().includes(q);
}

/**
 * Members: one page for everyone on the tracker plus the old Archive and
 * Cancelled lists, as tabs. Clicking a current member opens a side panel with
 * their block, notes and block history (matched by member_id). Data comes
 * from the server page; after any change router.refresh() reloads it.
 */
export function MembersView({ members, archive, initialTab, initialFilter }: { members: Member[]; archive: ArchiveRow[]; initialTab: MembersTab; initialFilter: MembersFilter }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<MembersTab>(initialTab);
  const [filter, setFilter] = useState<MembersFilter>(initialFilter);
  const [search, setSearch] = useState("");
  const [coach, setCoach] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = members.filter((m) => effectiveStatus(m) !== "Hold");
  const onHold = members.filter((m) => effectiveStatus(m) === "Hold");
  const cancelled = archive.filter((a) => a.archive_type === "cancelled");
  const history = archive.filter((a) => a.archive_type === "block_complete");
  const selected = members.find((m) => m.id === selectedId) ?? null;
  const q = search.trim().toLowerCase();

  const memberRows = (tab === "hold" ? onHold : current)
      .filter((m) => !coach || m.coach === coach)
      .filter((m) => matches(`${m.name} ${m.notes ?? ""}`, q))
      .filter((m) => {
        if (tab === "hold" || filter === "all") return true;
        if (filter === "attention") return isOverdue(m) || isDueSoon(m);
        if (filter === "overdue") return isOverdue(m);
        if (filter === "due") return isDueSoon(m);
        return m.due_status === "Upcoming";
      })
      .sort((a, b) => {
        const rank = (m: Member) => (isOverdue(m) ? 0 : isDueSoon(m) || isHoldEnding(m) ? 1 : 2);
        return rank(a) - rank(b) || a.name.localeCompare(b.name);
      });

  const archiveRows = (tab === "cancelled" ? cancelled : history).filter((a) => (!coach || a.coach === coach) && matches(`${a.name} ${a.notes ?? ""}`, q));
  const memberHistory = selected ? history.filter((a) => a.member_id === selected.id).slice(0, 8) : [];

  function reload() {
    startTransition(() => router.refresh());
  }

  async function markDone(id: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/program-tracker/members/${id}/block-done`, { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Could not mark this block done.");
      return;
    }
    reload();
  }

  const tabs: { key: MembersTab; label: string; count: number }[] = [
    { key: "current", label: "Current", count: current.length },
    { key: "hold", label: "On hold", count: onHold.length },
    { key: "cancelled", label: "Cancelled", count: cancelled.length },
    { key: "history", label: "Block history", count: history.length },
  ];

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Member lists" className="flex flex-wrap gap-1 border-b border-border">
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setTab(t.key);
                setSelectedId(null);
              }}
              className={`-mb-px border-b-2 px-3.5 py-3 text-sm font-semibold transition-colors ${
                tab === t.key ? "border-accent text-foreground" : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {t.label} <span className="font-normal text-muted">{t.count}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Search members…" aria-label="Search members" value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 w-52" />
          <Select aria-label="Filter by coach" value={coach} onChange={(e) => setCoach(e.target.value)} className="h-11 w-36">
            <option value="">All coaches</option>
            {PROGRAM_TRACKER_COACHES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <button onClick={() => setAdding(true)} className="h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:bg-accent-secondary">
            + Add member
          </button>
        </div>
      </div>

      {tab === "current" && (
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === f.key ? "border-accent/40 bg-accent/15 text-accent" : "border-border bg-surface-raised/60 text-muted hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-start gap-5">
        <div className={`min-w-0 flex-[999_1_560px] overflow-x-auto rounded-2xl border border-border bg-surface ${pending ? "opacity-70" : ""}`}>
          {tab === "current" || tab === "hold" ? (
            memberRows.length === 0 ? (
              <div className="p-6">
                <EmptyState message="No members match." />
              </div>
            ) : (
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted">
                    <th scope="col" className="px-4 py-3 font-medium">Member</th>
                    <th scope="col" className="px-4 py-3 font-medium">Coach</th>
                    <th scope="col" className="px-4 py-3 font-medium">Type</th>
                    <th scope="col" className="w-36 px-4 py-3 font-medium">Block</th>
                    <th scope="col" className="px-4 py-3 font-medium">{tab === "hold" ? "Back" : "Next due"}</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {memberRows.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedId(m.id)}
                      className={`cursor-pointer border-b border-border/60 last:border-0 hover:bg-surface-raised/60 ${selectedId === m.id ? "bg-surface-raised" : ""}`}
                    >
                      <th scope="row" className="px-4 py-3 font-semibold">
                        <button onClick={() => setSelectedId(m.id)} className="text-left text-foreground hover:underline">
                          {m.name}
                        </button>
                        {m.notes && <div className="max-w-[260px] truncate text-xs font-normal text-muted">{m.notes}</div>}
                      </th>
                      <td className="px-4 py-3">
                        <CoachBadge coach={m.coach} />
                      </td>
                      <td className="px-4 py-3">
                        <TypeBadge type={m.type} />
                      </td>
                      <td className="px-4 py-3">
                        <BlockBars member={m} tone={tone(m)} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{fmtDate(tab === "hold" ? holdEndOf(m) : m.next_due)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={dueStatusTone(m.due_status)}>{m.due_status === "Due this week" ? "Due by Mon" : m.due_status || "—"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : archiveRows.length === 0 ? (
            <div className="p-6">
              <EmptyState message={tab === "cancelled" ? "No cancelled members." : "No completed blocks yet."} />
            </div>
          ) : (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-medium">Member</th>
                  <th scope="col" className="px-4 py-3 font-medium">Coach</th>
                  <th scope="col" className="px-4 py-3 font-medium">Type</th>
                  <th scope="col" className="px-4 py-3 font-medium">{tab === "cancelled" ? "Last block start" : "Block"}</th>
                  <th scope="col" className="px-4 py-3 font-medium">Notes</th>
                  <th scope="col" className="px-4 py-3 font-medium">{tab === "cancelled" ? "Cancelled" : "Completed"}</th>
                </tr>
              </thead>
              <tbody>
                {archiveRows.map((a) => (
                  <tr key={a.id} className="border-b border-border/60 last:border-0">
                    <th scope="row" className="px-4 py-3 font-semibold text-foreground">
                      {a.name}
                    </th>
                    <td className="px-4 py-3">
                      <CoachBadge coach={a.coach} />
                    </td>
                    <td className="px-4 py-3">
                      <TypeBadge type={a.type} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {fmtDate(a.block_start)}
                      {tab === "history" && a.block_weeks ? ` · ${a.block_weeks} wks` : ""}
                    </td>
                    <td className="max-w-[260px] truncate px-4 py-3 text-muted" title={a.notes ?? undefined}>
                      {a.notes || ""}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{fmtDate(a.archived_at?.split("T")[0])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {selected && (tab === "current" || tab === "hold") && (
          <aside
            aria-label={`${selected.name} details`}
            className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] flex-col gap-5 overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 shadow-2xl lg:sticky lg:top-24 lg:z-auto lg:max-h-[calc(100vh-7rem)] lg:max-w-[400px] lg:flex-[1_1_340px] lg:rounded-2xl lg:shadow-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">{selected.name}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                  <CoachBadge coach={selected.coach} />
                  <TypeBadge type={selected.type} />
                </div>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                aria-label="Close details"
                className="flex h-9 w-9 flex-none items-center justify-center rounded-lg border border-border text-muted hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <div className="flex flex-col gap-2 rounded-xl bg-surface-raised p-4">
              <div className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{effectiveStatus(selected) === "Hold" ? "On hold" : "Current block"}</div>
              <BlockBars member={selected} tone={tone(selected)} />
              <div className="text-sm">
                {effectiveStatus(selected) === "Hold"
                  ? `Hold from ${fmtDate(selected.hold_start)} for ${selected.hold_weeks ?? "?"} weeks · ${whenLabel(selected)}`
                  : `Started ${fmtDate(selected.block_start)} · ${whenLabel(selected)}`}
              </div>
            </div>

            <div className="flex gap-2">
              {effectiveStatus(selected) !== "Hold" && (
                <button
                  onClick={() => markDone(selected.id)}
                  disabled={busy || pending}
                  className="h-11 flex-1 rounded-lg bg-accent text-sm font-bold text-accent-foreground hover:bg-accent-secondary disabled:opacity-50"
                >
                  {busy ? "Saving…" : "Block done"}
                </button>
              )}
              <button onClick={() => setEditing(selected)} className="h-11 flex-1 rounded-lg border border-border text-sm font-semibold hover:border-accent">
                Edit, hold or remove
              </button>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Notes</div>
              <p className="whitespace-pre-line text-sm text-foreground/85">{selected.notes || "No notes yet."}</p>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">Block history</div>
              {memberHistory.length === 0 ? (
                <p className="text-sm text-muted">No completed blocks yet.</p>
              ) : (
                <ul className="text-sm">
                  {memberHistory.map((a) => (
                    <li key={a.id} className="flex justify-between gap-3 border-t border-border/60 py-2">
                      <span>
                        {fmtDate(a.block_start)} · {a.block_weeks ?? "?"} wks
                      </span>
                      <span className="text-muted">done {fmtDate(a.archived_at?.split("T")[0])}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>

      {(editing || adding) && (
        <MemberModal
          member={editing}
          defaultCoach={coach || undefined}
          onClose={() => {
            setEditing(null);
            setAdding(false);
          }}
          onSaved={() => {
            setEditing(null);
            setAdding(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
