import { createClient } from "@/lib/supabase/server";
import { TrainingGroupId } from "@/lib/trainingGroup";

export interface TrainingPlanEntry {
  id: string;
  week_ending: string;
  training_group: TrainingGroupId;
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
