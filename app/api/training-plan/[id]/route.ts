import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Edits a planned session's topic/trainer/notes — director-only via RLS (see migration 0077_training_plan.sql), same trust split as every other Clinical Training write. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { topicId, topicText, trainerProviderId, notes } = (await request.json()) as {
    topicId?: string | null;
    topicText?: string | null;
    trainerProviderId?: string | null;
    notes?: string | null;
  };

  const patch: Record<string, unknown> = {};
  if (topicId !== undefined) patch.topic_id = topicId;
  if (topicText !== undefined) patch.topic_text = topicText;
  if (trainerProviderId !== undefined) patch.trainer_provider_id = trainerProviderId;
  if (notes !== undefined) patch.notes = notes;

  const supabase = await createClient();
  const { data, error } = await supabase.from("training_plan").update(patch).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

/** Removes a planned session entirely. Director-only via RLS. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { error } = await supabase.from("training_plan").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: true });
}
