/**
 * Originally ported 1:1 from adjust-programming.netlify.app's index.html so
 * a member's status here always agreed with what the standalone Program
 * Tracker site showed. That site is retired now — the Hub is the only
 * place this is tracked — so calcDueStatus below has since moved off its
 * original rolling-7-day "due this week" window onto a due-by-next-Monday
 * window (see dueWindowEnd) that matches how programming actually gets
 * planned a week ahead; everything else here (block/hold date math) is
 * unchanged.
 */

import { todayInClinicTz } from "@/lib/week";

export function localISO(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addWeeks(dateStr: string, weeks: number): string {
  const dt = new Date(dateStr + "T00:00:00");
  dt.setDate(dt.getDate() + weeks * 7);
  return localISO(dt);
}

/** Days from `day` (0=Sunday..6=Saturday) to the next Monday — always
 * strictly in the future, even when `day` is itself Monday (gives 7, not 0). */
function daysUntilNextMonday(day: number): number {
  return ((8 - day) % 7) || 7;
}

/** The start of the NEXT block — always the coming Monday, strictly after today (even if today is itself a Monday). */
export function nextMonday(): string {
  const dt = todayInClinicTz();
  dt.setHours(0, 0, 0, 0);
  dt.setDate(dt.getDate() + daysUntilNextMonday(dt.getDay()));
  return localISO(dt);
}

/** The Wednesday of the current Mon-Sun week, whatever day it is when a meeting is created — meetings always land on the day the team actually meets. */
export function thisWednesday(): string {
  const dt = todayInClinicTz();
  dt.setHours(0, 0, 0, 0);
  const day = dt.getDay();
  dt.setDate(dt.getDate() + (day === 0 ? -6 : 1 - day) + 2);
  return localISO(dt);
}

export function holdEndOf(m: { hold_start?: string | null; hold_weeks?: number | null }): string | null {
  return m?.hold_start && m?.hold_weeks ? addWeeks(m.hold_start, m.hold_weeks) : null;
}

/**
 * A hold scheduled to start in the future (e.g. set up in advance for a
 * trip starting next month) doesn't take effect until that date actually
 * arrives — until then the member is still genuinely training and should
 * read as Active everywhere (counts, the Status column, due-date math),
 * not Hold. The stored `status` field is set in advance on purpose (so
 * staff don't have to remember to come back and flip it later) — this is
 * what every display/count/due-status calculation should treat as true
 * right now, never the raw stored value directly.
 */
export function effectiveStatus(m: { status: string | null; hold_start?: string | null }): string | null {
  if (m.status === "Hold" && m.hold_start) {
    const t = todayInClinicTz();
    t.setHours(0, 0, 0, 0);
    const start = new Date(m.hold_start + "T00:00:00");
    if (start > t) return "Active";
  }
  return m.status;
}

export type DueStatus = "" | "OVERDUE" | "Due this week" | "Upcoming" | "On hold" | "Hold overdue" | "Hold ending soon";

/** The coming Monday, at midnight — see daysUntilNextMonday. Block/hold due
 * dates land on Mondays (blocks run in whole weeks), so this is the actual
 * next point anything can be due, not just a calendar boundary. */
function dueWindowEnd(from: Date): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + daysUntilNextMonday(d.getDay()));
  return d;
}

/**
 * "Due this week" means "due by the start of next week" — i.e. from today
 * through the coming Monday inclusive, so a block due next Monday already
 * shows up a full week ahead rather than only appearing the day it's due
 * (there'd be no time left to actually program it). Checked from ANY day —
 * Wednesday still shows everything through next Monday, not just to this
 * Sunday — since due dates land on Mondays, not scattered through the
 * week. (Previously a rolling 7-days-from-whenever-you-look window, kept
 * that way to match the standalone Program Tracker site's own math 1:1 —
 * that site is retired now the Hub is the only place this is tracked, so
 * nothing external needs to agree with this anymore.)
 */
export function calcDueStatus(nextDue: string | null, status: string | null, holdEnd: string | null): DueStatus {
  if (status === "Hold") {
    if (!holdEnd) return "On hold";
    const t = todayInClinicTz();
    t.setHours(0, 0, 0, 0);
    const d = new Date(holdEnd + "T00:00:00");
    if (d < t) return "Hold overdue";
    if (d <= dueWindowEnd(t)) return "Hold ending soon";
    return "On hold";
  }
  if (!nextDue) return "";
  const t = todayInClinicTz();
  t.setHours(0, 0, 0, 0);
  const d = new Date(nextDue + "T00:00:00");
  if (d < t) return "OVERDUE";
  if (d <= dueWindowEnd(t)) return "Due this week";
  return "Upcoming";
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "2-digit" });
}
