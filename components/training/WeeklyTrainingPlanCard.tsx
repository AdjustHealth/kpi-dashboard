import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { CATEGORICAL } from "@/components/charts/palette";
import { TrainingGroupId } from "@/lib/trainingGroup";
import { TrainingTopic } from "@/lib/trainingData";
import { TRAINING_PLAN_GROUPS, TrainingPlanEntry, TrainingPlanGroupId } from "@/lib/trainingPlan";
import { formatWeekLabel } from "@/lib/week";
import { TrainingPlanEntryRow } from "@/components/training/TrainingPlanEntryRow";
import { AddTrainingPlanEntryForm } from "@/components/training/AddTrainingPlanEntryForm";

/**
 * One week's Training Plan, as a card — the same group-by-group block the
 * standalone /training/plan board renders per week, factored out so it can
 * also be embedded directly on a senior physio's own meeting sheet (see
 * ProviderDetailView's senior variant). Same underlying training_plan rows
 * either way (lib/trainingPlan.ts), so an edit made here or on the main
 * board shows up in both places.
 */
export function WeeklyTrainingPlanCard({
  week,
  topics,
  providers,
  entries,
  canEdit,
  completedTopicIds,
  linkToFullPlan = false,
}: {
  week: string;
  topics: TrainingTopic[];
  providers: { id: string; name: string }[];
  entries: TrainingPlanEntry[];
  canEdit: boolean;
  /** Topic ids their own group's whole roster has already ticked off — shown as a green dot in the picker. See lib/trainingData.ts's fullyCompletedTopicIds. */
  completedTopicIds?: Set<string>;
  /** Shows a "Full Training Plan →" link in the card header — on by default when embedded elsewhere (e.g. a meeting sheet), off on the board itself where every week already renders as its own card. */
  linkToFullPlan?: boolean;
}) {
  const topicsByGroup = new Map<TrainingGroupId, TrainingTopic[]>();
  for (const t of topics) topicsByGroup.set(t.training_group, [...(topicsByGroup.get(t.training_group) ?? []), t]);
  const entriesByGroup = new Map<TrainingPlanGroupId, TrainingPlanEntry[]>();
  for (const e of entries) entriesByGroup.set(e.training_group, [...(entriesByGroup.get(e.training_group) ?? []), e]);

  // One categorical colour per group, in the fixed order TRAINING_PLAN_GROUPS is declared —
  // purely a visual grouping device (same convention as JbvPartnerGrid), not a status signal.
  const groupColor = new Map<TrainingPlanGroupId, string>(
    TRAINING_PLAN_GROUPS.map((group, i) => [group.id, CATEGORICAL[i]]),
  );

  return (
    <Card
      title={`Clinical Training — Week of ${formatWeekLabel(week)}`}
      action={
        linkToFullPlan ? (
          <Link href="/training/plan" className="text-xs font-semibold text-accent hover:underline">
            Full Training Plan →
          </Link>
        ) : undefined
      }
    >
      <div className="flex flex-col divide-y divide-border/60">
        {TRAINING_PLAN_GROUPS.map((group) => {
          const groupEntries = entriesByGroup.get(group.id) ?? [];
          const groupTopics = topicsByGroup.get(group.topicGroup) ?? [];
          const existingEntryIds = new Set(groupEntries.map((e) => e.id));
          const color = groupColor.get(group.id)!;
          return (
            <div
              key={group.id}
              className="flex flex-col gap-2 border-l-[3px] py-3.5 pl-3 first:pt-0 last:pb-0 sm:flex-row sm:gap-4"
              style={{ borderColor: `${color}55` }}
            >
              <div className="flex-none sm:w-40">
                <span
                  className="inline-flex rounded-md border px-2 py-1 text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color, borderColor: `${color}55`, backgroundColor: `${color}1a` }}
                >
                  {group.label}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {groupEntries.map((entry) => (
                  <TrainingPlanEntryRow
                    key={entry.id}
                    entry={entry}
                    topics={groupTopics}
                    providers={providers}
                    canEdit={canEdit}
                    completedTopicIds={completedTopicIds}
                  />
                ))}
                {canEdit && groupEntries.length === 0 && (
                  <AddTrainingPlanEntryForm
                    weekEnding={week}
                    trainingGroup={group.id}
                    topics={groupTopics}
                    providers={providers}
                    completedTopicIds={completedTopicIds}
                    existingEntryIds={existingEntryIds}
                  />
                )}
                {!canEdit && groupEntries.length === 0 && <div className="text-xs text-muted">Not planned yet.</div>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
