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
