"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Member } from "@/lib/programTracker/types";
import { effectiveStatus } from "@/lib/programTracker/date";
import { attentionGroups, blockProgress, isOverdue, whenLabel } from "@/lib/programTracker/summary";
import { MemberModal } from "@/components/programTracker/MemberModal";
import { TypeBadge } from "@/components/programTracker/badges";

type GroupKey = "overdue" | "dueSoon" | "holdsEnding";
const GROUPS: { key: GroupKey; title: string; sub: string; color: string }[] = [
  { key: "overdue", title: "Overdue", sub: "program these first", color: "var(--danger)" },
  { key: "dueSoon", title: "Due by Monday", sub: "block ends, new program needed", color: "var(--warning)" },
  { key: "holdsEnding", title: "Holds ending", sub: "back from hold soon, check in", color: "var(--muted)" },
];

/** Little week bars for the current block: filled up to the week the member is in. */
export function BlockBars({ member, tone }: { member: Member; tone: string }) {
  const p = blockProgress(member);
  const of = p?.of ?? member.block_weeks ?? 4;
  return (
    <div>
      <div className="flex gap-[3px]" aria-hidden>
        {Array.from({ length: of }, (_, i) => (
          <div key={i} className="h-1.5 flex-1 rounded-full" style={{ background: p && i < p.week ? tone : "var(--surface-raised)" }} />
        ))}
      </div>
      <div className="mt-1.5 text-xs text-muted">{effectiveStatus(member) === "Hold" ? "On hold" : p ? `Week ${p.week} of ${p.of}` : "Block not started"}</div>
    </div>
  );
}

/**
 * My List: a coach's week as an action list. Group membership is fixed when
 * the page loads, so a member stays in place (greyed, ticked) after "Block
 * done" instead of jumping away — the progress bar counts those.
 */
export function MyWeek({ initialMembers, coach }: { initialMembers: Member[]; coach: string }) {
  const [members, setMembers] = useState(initialMembers);
  const [groupIds] = useState(() => {
    const g = attentionGroups(initialMembers);
    return { overdue: g.overdue.map((m) => m.id), dueSoon: g.dueSoon.map((m) => m.id), holdsEnding: g.holdsEnding.map((m) => m.id) };
  });
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const grouped = new Set([...groupIds.overdue, ...groupIds.dueSoon, ...groupIds.holdsEnding]);
  const rest = members
    .filter((m) => !grouped.has(m.id))
    .sort((a, b) => (a.next_due ?? "9999").localeCompare(b.next_due ?? "9999") || a.name.localeCompare(b.name));
  const toProgram = [...groupIds.overdue, ...groupIds.dueSoon].filter((id) => byId.has(id));
  const doneCount = toProgram.filter((id) => doneIds.has(id)).length;
  const active = members.filter((m) => effectiveStatus(m) === "Active").length;
  const onHold = members.filter((m) => effectiveStatus(m) === "Hold").length;

  async function refresh() {
    const res = await fetch(`/api/program-tracker/members?coach=${encodeURIComponent(coach)}`);
    const json = await res.json().catch(() => ({}));
    if (res.ok) setMembers(json.data);
  }

  async function markDone(id: string) {
    setBusyId(id);
    setError(null);
    const res = await fetch(`/api/program-tracker/members/${id}/block-done`, { method: "POST" });
    setBusyId(null);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Could not mark this block done.");
      return;
    }
    setDoneIds((s) => new Set(s).add(id));
    await refresh();
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {coach} · {active} active · {onHold} on hold
        </p>
        <button onClick={() => setAdding(true)} className="h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:bg-accent-secondary">
          + Add member
        </button>
      </div>

      {toProgram.length > 0 && (
        <div className="flex items-center gap-4 rounded-xl border border-border bg-surface px-5 py-4">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
            <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(doneCount / toProgram.length) * 100}%` }} />
          </div>
          <div className="whitespace-nowrap text-sm">
            <b>
              {doneCount} of {toProgram.length}
            </b>{" "}
            <span className="text-muted">programmed</span>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      {GROUPS.map((g) => {
        const rows = groupIds[g.key].map((id) => byId.get(id)).filter((m): m is Member => !!m);
        if (rows.length === 0) return null;
        return (
          <section key={g.key} className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} aria-hidden />
              <h2 className="text-[15px] font-semibold">{g.title}</h2>
              <span className="text-sm text-muted">{g.sub}</span>
            </div>
            {rows.map((m) => {
              const done = doneIds.has(m.id);
              const isHold = effectiveStatus(m) === "Hold";
              return (
                <div
                  key={m.id}
                  className={`flex flex-wrap items-center gap-4 rounded-xl border bg-surface py-3.5 pl-5 pr-4 transition-opacity ${done ? "opacity-60" : ""}`}
                  style={{ borderColor: !done && isOverdue(m) ? "color-mix(in srgb, var(--danger) 45%, transparent)" : "var(--border)" }}
                >
                  <button onClick={() => setEditing(m)} className="min-w-0 flex-[1_1_220px] text-left">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold text-foreground hover:underline">{m.name}</span>
                      <TypeBadge type={m.type} />
                    </span>
                    {m.notes && <span className="mt-1 block truncate text-sm text-muted">{m.notes}</span>}
                  </button>
                  <div className="flex-[0_1_170px]">
                    <BlockBars member={m} tone={done ? "color-mix(in srgb, var(--accent) 35%, transparent)" : g.color} />
                  </div>
                  <div className="flex-[0_0_140px] text-sm font-semibold" style={{ color: done ? "var(--muted)" : g.color }}>
                    {whenLabel(m)}
                  </div>
                  {done ? (
                    <span className="inline-flex h-11 min-w-32 items-center justify-center rounded-lg border border-accent/30 bg-accent/10 text-sm font-semibold text-accent">✓ Done</span>
                  ) : isHold ? (
                    <button
                      onClick={() => setEditing(m)}
                      className="h-11 min-w-32 rounded-lg border border-border bg-surface-raised text-sm font-semibold text-foreground hover:border-accent"
                    >
                      Update hold
                    </button>
                  ) : (
                    <button
                      onClick={() => markDone(m.id)}
                      disabled={busyId === m.id}
                      className="h-11 min-w-32 rounded-lg bg-accent text-sm font-bold text-accent-foreground hover:bg-accent-secondary disabled:opacity-50"
                    >
                      {busyId === m.id ? "Saving…" : "Block done"}
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}

      {toProgram.length === 0 && groupIds.holdsEnding.length === 0 && (
        <p className="rounded-xl border border-border bg-surface px-5 py-6 text-sm text-muted">Nothing overdue or due by Monday. You&apos;re all caught up.</p>
      )}

      <details className="rounded-xl border border-border bg-surface px-5 py-4">
        <summary className="cursor-pointer text-[15px] font-semibold">
          Everyone else <span className="font-normal text-muted">· {rest.length} members</span>
        </summary>
        <ul className="mt-3 text-sm">
          {rest.map((m) => (
            <li key={m.id} className="border-t border-border/60">
              <button onClick={() => setEditing(m)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-accent">
                <span className="font-medium">{m.name}</span>
                <span className="text-muted">{whenLabel(m)}</span>
              </button>
            </li>
          ))}
        </ul>
        <Link href="/gym" className="mt-2 inline-block text-sm font-semibold text-accent hover:underline">
          See everyone in Members →
        </Link>
      </details>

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
