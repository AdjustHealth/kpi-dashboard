import Link from "next/link";
import { PageHeader } from "@/components/nav/PageHeader";
import { createClient } from "@/lib/supabase/server";
import { requireSection, getAccessContext } from "@/lib/auth/access";
import { getTrainingPlan, TrainingPlanEntry, trainingPlanTrainers } from "@/lib/trainingPlan";
import { TrainingTopic, TrainingCompletion, fullyCompletedTopicIds } from "@/lib/trainingData";
import { defaultPlanningQuarter, weekEndingsInRange, snapToWeekEnding } from "@/lib/week";
import { TrainingPlanRangePicker } from "@/components/training/TrainingPlanRangePicker";
import { WeeklyTrainingPlanCard } from "@/components/training/WeeklyTrainingPlanCard";
import { Provider } from "@/lib/types";

export default async function TrainingPlanPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireSection("clinical_training");
  const { from: fromParam, to: toParam } = await searchParams;
  const { isDirector } = await getAccessContext();

  const defaultRange = defaultPlanningQuarter();
  const from = fromParam ? snapToWeekEnding(fromParam) : defaultRange.from;
  const to = toParam ? snapToWeekEnding(toParam) : defaultRange.to;
  const weeks = weekEndingsInRange(from, to);

  const supabase = await createClient();
  const [{ data: providersData }, { data: topicsData }, { data: completionsData }, entries] = await Promise.all([
    supabase.from("providers").select("*").eq("active", true).order("sort_order"),
    supabase.from("training_topics").select("*"),
    supabase.from("training_completions").select("*"),
    getTrainingPlan(from, to),
  ]);
  const allProviders = (providersData ?? []) as Provider[];
  const providers = trainingPlanTrainers(allProviders.map((p) => ({ id: p.id, name: p.name })));
  const topics = (topicsData ?? []) as TrainingTopic[];
  const completedTopicIds = fullyCompletedTopicIds(allProviders, topics, (completionsData ?? []) as TrainingCompletion[]);

  const entriesByWeek = new Map<string, TrainingPlanEntry[]>();
  for (const e of entries) entriesByWeek.set(e.week_ending, [...(entriesByWeek.get(e.week_ending) ?? []), e]);

  return (
    <>
      <PageHeader title="Training Plan" subtitle="Which topic's next, and who's running it, per group." showWeekSelector={false} />
      <div className="flex flex-col gap-6 p-8">
        <Link href="/training" className="flex w-fit items-center gap-1.5 text-sm font-semibold text-muted hover:text-foreground">
          ← Clinical Training
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-xl text-xs text-muted">
            {isDirector
              ? "Plan ahead which topic each group covers and who's running it - everyone with Clinical Training access can see this, only directors can edit it. Also shows on Marcio's and Sam's own meeting sheets, for the week they're on."
              : "Read-only - this is where topics and trainers get planned ahead for each group."}
          </p>
          <TrainingPlanRangePicker from={from} to={to} />
        </div>

        {weeks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">That range has no weeks in it.</div>
        ) : (
          weeks.map((week) => (
            <WeeklyTrainingPlanCard
              key={week}
              week={week}
              topics={topics}
              providers={providers}
              entries={entriesByWeek.get(week) ?? []}
              canEdit={isDirector}
              completedTopicIds={completedTopicIds}
            />
          ))
        )}
      </div>
    </>
  );
}
