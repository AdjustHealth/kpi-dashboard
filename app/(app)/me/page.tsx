import { PageHeader } from "@/components/nav/PageHeader";
import { createClient } from "@/lib/supabase/server";
import { myProvider, getMyProviderHistory, getMyMeetingNotes } from "@/lib/providerIdentity";
import { getRoleTargets } from "@/lib/clinicData";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachNameForLogin, currentMembersQuery, withLiveDueStatus } from "@/lib/programTracker/db";
import { effectiveStatus } from "@/lib/programTracker/date";
import { Member } from "@/lib/programTracker/types";
import { MyStatsCharts } from "@/components/me/MyStatsCharts";
import { MyGoalsCard } from "@/components/me/MyGoalsCard";
import { MyCancellationsSection } from "@/components/me/MyCancellationsSection";
import { MyActionStepsCard } from "@/components/me/MyActionStepsCard";
import { MyClinicalTrainingCard } from "@/components/me/MyClinicalTrainingCard";
import { NewPatientsCard } from "@/components/provider/NewPatientsCard";
import { ColorKpiTile, KPI_ICON_PATHS } from "@/components/ui/ColorKpiTile";
import { Card } from "@/components/ui/Card";
import { defaultWeekEnding, trackingHistoryWeeks } from "@/lib/week";
import { ROLE_LABELS } from "@/lib/providerSchema";
import { trainingGroupForProvider, trainingGroupLabel } from "@/lib/trainingGroup";
import { getTrainingTopics, getCompletionsForProvider } from "@/lib/trainingData";

export default async function MyDashboardPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { week: weekParam } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ provider, error: providerLookupError }, coach] = await Promise.all([
    myProvider(user?.email),
    // Admin client: a coach may not hold the Adjust Gym grant, but always sees their own counts.
    coachNameForLogin(createAdminClient(), user?.email),
  ]);

  if (providerLookupError) {
    return (
      <>
        <PageHeader title="My Dashboard" showWeekSelector={false} />
        <div className="p-8">
          <p className="text-sm text-danger">Could not load your dashboard: {providerLookupError}</p>
        </div>
      </>
    );
  }

  if (!provider && !coach) {
    return (
      <>
        <PageHeader title="My Dashboard" showWeekSelector={false} />
        <div className="p-8">
          <p className="text-sm text-muted">
            Couldn&apos;t match your login to a provider or coach. If this is your dashboard, let Michael know so this can be pointed at the right
            name.
          </p>
        </div>
      </>
    );
  }

  const week = weekParam ?? defaultWeekEnding();
  let history: Awaited<ReturnType<typeof getMyProviderHistory>>["history"] = [];
  let statsError: string | null = null;
  let occupancyTarget: number | null = null;
  let pvaTarget: number | null = null;
  let fbaTarget: number | null = null;
  let newPatientNames: string[] = [];
  let meetingNotes: Awaited<ReturnType<typeof getMyMeetingNotes>> | null = null;
  if (provider) {
    const [historyResult, roleTargets, meetingNotesResult] = await Promise.all([
      getMyProviderHistory(provider.id, week, trackingHistoryWeeks(week)),
      getRoleTargets(),
      getMyMeetingNotes(provider.id, week),
    ]);
    history = historyResult.history;
    statsError = historyResult.error;
    meetingNotes = meetingNotesResult;
    const effectiveTargets = { ...(roleTargets[provider.role] ?? {}), ...(provider.targets ?? {}) };
    occupancyTarget = typeof effectiveTargets.occupancy_pct === "number" ? effectiveTargets.occupancy_pct : null;
    pvaTarget = typeof effectiveTargets.ucva === "number" ? effectiveTargets.ucva : null;
    fbaTarget = typeof effectiveTargets.fba === "number" ? effectiveTargets.fba : null;
    const thisWeekNames = history.find((h) => h.week_ending === week)?.metrics.new_patient_names;
    newPatientNames = Array.isArray(thisWeekNames) ? (thisWeekNames as string[]) : [];
  }

  let trainingSummary: { groupLabel: string; complete: number; total: number } | null = null;
  if (provider) {
    const currentTrainingGroup = trainingGroupForProvider(provider);
    if (currentTrainingGroup) {
      const [topics, completions] = await Promise.all([
        getTrainingTopics(currentTrainingGroup),
        getCompletionsForProvider(provider.id),
      ]);
      const completedIds = new Set(completions.map((c) => c.topic_id));
      trainingSummary = {
        groupLabel: trainingGroupLabel(currentTrainingGroup),
        complete: topics.filter((t) => completedIds.has(t.id)).length,
        total: topics.length,
      };
    }
  }

  let gymCounts: { active: number; onHold: number; overdue: number; dueThisWeek: number } | null = null;
  let gymError: string | null = null;
  if (coach) {
    // Admin client, scoped to this login's own coach name — same self-service pattern as myProvider().
    const gymSupabase = createAdminClient();
    const { data, error } = await currentMembersQuery(gymSupabase).eq("coach", coach);
    if (error) {
      gymError = error.message;
    } else {
      const members = withLiveDueStatus((data ?? []) as unknown as Member[]);
      gymCounts = {
        active: members.filter((m) => effectiveStatus(m) === "Active").length,
        onHold: members.filter((m) => effectiveStatus(m) === "Hold").length,
        overdue: members.filter((m) => m.due_status === "OVERDUE" || m.due_status === "Hold overdue").length,
        dueThisWeek: members.filter((m) => m.due_status === "Due this week" || m.due_status === "Hold ending soon").length,
      };
    }
  }

  return (
    <>
      <PageHeader title="My Dashboard" subtitle={provider ? ROLE_LABELS[provider.role] : undefined} />
      <div className="flex flex-col gap-6 p-8">
        {provider &&
          (statsError ? (
            <p className="text-sm text-danger">Could not load your stats: {statsError}</p>
          ) : (
            <>
              <MyStatsCharts history={history} occupancyTarget={occupancyTarget} pvaTarget={pvaTarget} fbaTarget={fbaTarget} />
              <NewPatientsCard names={newPatientNames} />
              {meetingNotes && !meetingNotes.error && (
                <MyActionStepsCard
                  thisWeek={meetingNotes.thisWeek}
                  lastWeek={meetingNotes.lastWeek}
                  categorized={provider.role === "senior_physio"}
                />
              )}
              <MyGoalsCard goals={provider.goals ?? []} />
            </>
          ))}

        {trainingSummary && (
          <MyClinicalTrainingCard
            groupLabel={trainingSummary.groupLabel}
            complete={trainingSummary.complete}
            total={trainingSummary.total}
          />
        )}

        {provider && <MyCancellationsSection key={week} week={week} />}

        {gymError && <p className="text-sm text-danger">Could not load your coaching load: {gymError}</p>}
        {gymCounts && (
          <Card title="Adjust Gym - Your Coaching Load">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <ColorKpiTile label="Active" value={gymCounts.active} color="var(--success)" iconPath={KPI_ICON_PATHS.active} />
              <ColorKpiTile label="On Hold" value={gymCounts.onHold} color="var(--muted)" iconPath={KPI_ICON_PATHS.hold} />
              <ColorKpiTile label="Overdue" value={gymCounts.overdue} color="var(--danger)" iconPath={KPI_ICON_PATHS.overdue} />
              <ColorKpiTile label="Due This Week" value={gymCounts.dueThisWeek} color="var(--warning)" iconPath={KPI_ICON_PATHS.dueWeek} />
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
