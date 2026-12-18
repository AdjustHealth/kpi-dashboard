import { PageHeader } from "@/components/nav/PageHeader";
import { MembersView, type MembersFilter, type MembersTab } from "@/components/programTracker/MembersView";
import { withLiveDueStatus } from "@/lib/programTracker/summary";
import { createProgramTrackerAdminClient } from "@/lib/programTracker/supabaseAdmin";
import { ArchiveRow, Member } from "@/lib/programTracker/types";
import { requireSection } from "@/lib/auth/access";

const TABS: MembersTab[] = ["current", "hold", "cancelled", "history"];
const FILTERS: MembersFilter[] = ["all", "attention", "overdue", "due", "upcoming"];

/**
 * Members: everyone on the tracker, plus what used to be the separate Archive
 * (?tab=history) and Cancelled (?tab=cancelled) pages, as tabs.
 * ?view=attention opens Current filtered to overdue and due by Monday.
 */
export default async function GymMembersPage({ searchParams }: { searchParams: Promise<{ tab?: string; view?: string }> }) {
  await requireSection("adjust_gym");
  const { tab, view } = await searchParams;
  const initialTab = TABS.includes(tab as MembersTab) ? (tab as MembersTab) : "current";
  const initialFilter = FILTERS.includes(view as MembersFilter) ? (view as MembersFilter) : "all";

  let members: Member[] = [];
  let archive: ArchiveRow[] = [];
  let error: string | null = null;
  try {
    const supabase = createProgramTrackerAdminClient();
    const [m, a] = await Promise.all([
      supabase.from("members").select("*"),
      supabase.from("archive").select("*").order("archived_at", { ascending: false }),
    ]);
    if (m.error || a.error) error = (m.error ?? a.error)!.message;
    members = withLiveDueStatus((m.data ?? []) as unknown as Member[]);
    archive = (a.data ?? []) as ArchiveRow[];
  } catch (e) {
    error = e instanceof Error ? e.message : "Unknown error";
  }

  return (
    <>
      <PageHeader title="Members" showWeekSelector={false} />
      {error ? (
        <p className="p-8 text-sm text-danger">Could not load members: {error}</p>
      ) : (
        <MembersView members={members} archive={archive} initialTab={initialTab} initialFilter={initialFilter} />
      )}
    </>
  );
}
