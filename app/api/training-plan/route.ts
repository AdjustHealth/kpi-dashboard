import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Adds a new planned session to the Training Plan board — director-only via RLS (see migration 0077_training_plan.sql). */
export async function POST(request: NextRequest) {
  const { weekEnding, trainingGroup, topicId, topicText, trainerProviderId, notes } = (await request.json()) as {
    weekEnding?: string;
    trainingGroup?: string;
    topicId?: string | null;
    topicText?: string | null;
    trainerProviderId?: string | null;
    notes?: string | null;
  };
  if (!weekEnding || !trainingGroup) return NextResponse.json({ error: "weekEnding and trainingGroup are required" }, { status: 400 });

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("training_plan")
    .select("sort_order")
    .eq("week_ending", weekEnding)
    .eq("training_group", trainingGroup)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = ((existing?.sort_order as number | undefined) ?? 0) + 1;

  const { data, error } = await supabase
    .from("training_plan")
    .insert({
      week_ending: weekEnding,
      training_group: trainingGroup,
      topic_id: topicId ?? null,
      topic_text: topicText ?? null,
      trainer_provider_id: trainerProviderId ?? null,
      notes: notes ?? null,
      sort_order: sortOrder,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
