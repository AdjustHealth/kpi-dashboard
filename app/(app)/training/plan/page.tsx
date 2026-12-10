import Link from "next/link";
import { PageHeader } from "@/components/nav/PageHeader";
import { createClient } from "@/lib/supabase/server";
import { requireSection, getAccessContext } from "@/lib/auth/access";
import { TRAINING_GROUPS, TrainingGroupId } from "@/lib/trainingGroup";
import { getTrainingPlan, TrainingPlanEntry } from "@/lib/trainingPlan";
import { TrainingTopic } from "@/lib/trainingData";
import { defaultPlanningQuarter, weekEndingsInRange, formatWeekLabel, snapToWeekEnding } from "@/lib/week";
import { TrainingPlanEntryRow } from "@/components/training/TrainingPlanEntryRow";
import { AddTrainingPlanEntryForm } from "@/components/training/AddTrainingPlanEntryForm";
import { TrainingPlanRangePicker } from "@/components/training/TrainingPlanRangePicker";

export default async function TrainingPlanPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireSection("clinical_training");
  const { from: fromParam, to: toParam } = await searchParams;
  const { isDirector } = await getAccessContext();

  const defaultRange = defaultPlanningQuarter();
  const from = fromParam ? snapToWeekEnding(fromParam) : defaultRange.from;
  const to = toParam ? snapToWeekEnding(toParam) : defaultRange.to;
  const weeks = weekEndingsInRange(from, to);

  const supabase = await createClient();
  const [{ data: providersData }, { data: topicsData }, entries] = await Promise.all([
    supabase.from("providers").select("id, name").eq("active", true).order("sort_order"),
    supabase.from("training_topics").select("*"),
    getTrainingPlan(from, to),
  ]);
  const providers = (providersData ?? []) as { id: string; name: string }[];
  const topics = (topicsData ?? []) as TrainingTopic[];
  const topicsByGroup = new Map<TrainingGroupId, TrainingTopic[]>();
  for (const t of topics) topicsByGroup.set(t.training_group, [...(topicsByGroup.get(t.training_group) ?? []), t]);

  const entriesByWeekGroup = new Map<string, TrainingPlanEntry[]>();
  for (const e of entries) {
    const key = `${e.week_ending}:${e.training_group}`;
    entriesByWeekGroup.set(key, [...(entriesByWeekGroup.get(key) ?? []), e]);
  }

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
              ? "Plan ahead which topic each group covers and who's running it - everyone with Clinical Training access can see this, only directors can edit it."
              : "Read-only - this is where topics and trainers get planned ahead for each group."}
          </p>
          <TrainingPlanRangePicker from={from} to={to} />
        </div>

        {weeks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">That range has no weeks in it.</div>
        ) : (
          weeks.map((week) => (
            <div key={week} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
              <div className="text-sm font-bold text-foreground">Week of {formatWeekLabel(week)}</div>
              <div className="flex flex-col gap-3">
                {TRAINING_GROUPS.map((group) => {
                  const groupEntries = entriesByWeekGroup.get(`${week}:${group.id}`) ?? [];
                  const groupTopics = topicsByGroup.get(group.id) ?? [];
                  return (
                    <div key={group.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
                      <div className="w-36 flex-none pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{group.label}</div>
                      <div className="flex flex-1 flex-col gap-1.5">
                        {groupEntries.map((entry) => (
                          <TrainingPlanEntryRow key={entry.id} entry={entry} topics={groupTopics} providers={providers} canEdit={isDirector} />
                        ))}
                        {isDirector && (
                          <AddTrainingPlanEntryForm weekEnding={week} trainingGroup={group.id} topics={groupTopics} providers={providers} />
                        )}
                        {!isDirector && groupEntries.length === 0 && <div className="pt-2 text-xs text-muted">Not planned yet.</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
