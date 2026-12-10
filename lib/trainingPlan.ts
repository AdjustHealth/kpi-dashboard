import { createClient } from "@/lib/supabase/server";
import { TrainingGroupId } from "@/lib/trainingGroup";

/**
 * The Training Plan board's own groups — how the weekly sessions are
 * actually scheduled and run — which is NOT the same breakdown as Clinical
 * Training's completion-tracking groups (TrainingGroupId/TRAINING_GROUPS).
 * In particular, Associate Physio is one curriculum/roster for completion
 * purposes, but is actually run as two separate weekly meeting groups
 * (Wilson & Dean; Tayla & Ilan) — `topicGroup` is what still ties each
 * planning group back to the right topic list and completion data.
 */
export type TrainingPlanGroupId = "new_grad" | "associate_2" | "associate_3" | "senior_physio" | "ep" | "massage";

export const TRAINING_PLAN_GROUPS: { id: TrainingPlanGroupId; label: string; topicGroup: TrainingGroupId }[] = [
  { id: "new_grad", label: "New Graduates", topicGroup: "new_grad" },
  { id: "associate_2", label: "Group 2 (Wilson & Dean)", topicGroup: "associate" },
  { id: "associate_3", label: "Group 3 (Tayla & Ilan)", topicGroup: "associate" },
  { id: "senior_physio", label: "Senior Physio", topicGroup: "senior_physio" },
  { id: "ep", label: "Exercise Physiology", topicGroup: "ep" },
  { id: "massage", label: "Massage Therapy", topicGroup: "massage" },
];

export interface TrainingPlanEntry {
  id: string;
  week_ending: string;
  training_group: TrainingPlanGroupId;
  topic_id: string | null;
  topic_text: string | null;
  trainer_provider_id: string | null;
  notes: string | null;
  sort_order: number;
}

/** Every planned session between `fromWeek` and `toWeek` inclusive, across every group — the Training Plan board's one fetch for its whole grid. */
export async function getTrainingPlan(fromWeek: string, toWeek: string): Promise<TrainingPlanEntry[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("training_plan")
    .select("*")
    .gte("week_ending", fromWeek)
    .lte("week_ending", toWeek)
    .order("week_ending")
    .order("sort_order");
  return (data ?? []) as TrainingPlanEntry[];
}

/**
 * The only people who ever actually run a Clinical Training session —
 * Michael, Sam and Marcio rotate through the weekly groups (see the
 * Training Plan feature itself). The trainer picker is scoped to just
 * these three rather than every active provider. Matched by first name
 * only, case-insensitively — same reasoning as isExcludedFromTraining's
 * Michael check (lib/trainingGroup.ts): none of these three first names
 * belong to anyone else on staff, and matching on just the first name
 * means an exact-casing/surname-formatting mismatch against however a
 * provider's name actually landed in the database (e.g. "Marcio Dos
 * Santos" vs "Marcio dos Santos") can't silently drop someone off the list.
 */
const TRAINER_FIRST_NAMES = ["michael", "sam", "marcio"];

export function trainingPlanTrainers<T extends { name: string }>(providers: T[]): T[] {
  return providers.filter((p) => TRAINER_FIRST_NAMES.includes(p.name.trim().split(/\s+/)[0]?.toLowerCase()));
}
