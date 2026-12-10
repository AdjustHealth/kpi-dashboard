import { notFound } from "next/navigation";
import { PageHeader } from "@/components/nav/PageHeader";
import { ProviderDetailView } from "@/components/provider/ProviderDetailView";
import { getProviderDetailData } from "@/lib/providerData";
import { getClinicHistory, getRoleTargets, getNotRebookedClients, getDropOutRateHistory } from "@/lib/clinicData";
import { createClient } from "@/lib/supabase/server";
import { defaultWeekEnding, weeksBetween, TRACKING_START_WEEK_ENDING } from "@/lib/week";
import { requireProviderRole, getAccessContext } from "@/lib/auth/access";
import { getTrainingPlan, trainingPlanTrainers } from "@/lib/trainingPlan";
import { TrainingTopic, TrainingCompletion, fullyCompletedTopicIds } from "@/lib/trainingData";
import { Provider } from "@/lib/types";

export default async function SeniorPhysioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  await requireProviderRole("senior_physio");
  const { id } = await params;
  const { week: weekParam } = await searchParams;
  const week = weekParam ?? defaultWeekEnding();

  // Senior physio pages show every tracked week, uncapped — unlike the
  // fixed trailing window everywhere else, directors want to see a senior's
  // whole trend, not just a recent slice (bonus-tier cumulative turnover
  // still only counts weeks since this senior physio actually started the
  // role — ProviderDetailView filters that down separately).
  const supabase = await createClient();
  const { data: providerRow } = await supabase.from("providers").select("targets").eq("id", id).maybeSingle();
  const seniorSince =
    typeof providerRow?.targets?.senior_since === "string" ? (providerRow.targets.senior_since as string) : null;
  const historyWeeks = weeksBetween(TRACKING_START_WEEK_ENDING, week) + 1;

  const [
    {
      provider,
      history,
      currentMeetingNotes,
      previousMeetingNotes,
      previousAgendaItems,
      sixWeekReviewNames,
      sixWeekReviewWeek,
      generalAgendaText,
      previousGeneralAgendaText,
    },
    clinicHistory,
    roleTargets,
    { data: trainingProvidersData },
    { data: trainingTopicsData },
    { data: trainingCompletionsData },
    trainingPlanEntries,
    { isDirector },
  ] = await Promise.all([
    getProviderDetailData(id, week, historyWeeks),
    getClinicHistory(week, historyWeeks),
    getRoleTargets(),
    supabase.from("providers").select("*").eq("active", true).order("sort_order"),
    supabase.from("training_topics").select("*"),
    supabase.from("training_completions").select("*"),
    getTrainingPlan(week, week),
    getAccessContext(),
  ]);
  if (!provider || provider.role !== "senior_physio") notFound();
  const trainingProviders = (trainingProvidersData ?? []) as Provider[];
  const trainingTopics = (trainingTopicsData ?? []) as TrainingTopic[];
  const completedTopicIds = fullyCompletedTopicIds(trainingProviders, trainingTopics, (trainingCompletionsData ?? []) as TrainingCompletion[]);
  const [notRebookedClients, dropOutRateHistory] = await Promise.all([
    getNotRebookedClients(provider.name),
    getDropOutRateHistory(provider.name, history.map((h) => h.week_ending)),
  ]);
  // KPI Scorecard's own Drop Out Rate row reads this off each week's
  // metrics, same as every other KPI — ProviderCharts' trend line below
  // still gets the raw dropOutRateHistory array directly.
  const dropOutRateByWeek = new Map(dropOutRateHistory.map((d) => [d.week_ending, d]));
  for (const h of history) {
    const d = dropOutRateByWeek.get(h.week_ending);
    h.metrics = { ...h.metrics, drop_out_rate: d?.value ?? null, drop_out_rate_detail: d?.detail ?? null };
  }

  return (
    <>
      <PageHeader title={provider.name} subtitle="Senior Physio" backTo="history" />
      <ProviderDetailView
        provider={provider}
        week={week}
        history={history}
        currentMeetingNotes={currentMeetingNotes}
        previousMeetingNotes={previousMeetingNotes}
        sixWeekReviewNames={sixWeekReviewNames}
        sixWeekReviewWeek={sixWeekReviewWeek}
        notRebookedClients={notRebookedClients}
        dropOutRateHistory={dropOutRateHistory}
        clinicHistory={clinicHistory}
        seniorSince={seniorSince}
        roleTargets={roleTargets}
        generalAgendaText={generalAgendaText}
        previousAgendaItems={previousAgendaItems}
        previousGeneralAgendaText={previousGeneralAgendaText}
        trainingPlan={{
          topics: trainingTopics,
          providers: trainingPlanTrainers(trainingProviders.map((p) => ({ id: p.id, name: p.name }))),
          entries: trainingPlanEntries,
          canEdit: isDirector,
          completedTopicIds,
        }}
        variant="senior"
      />
    </>
  );
}
