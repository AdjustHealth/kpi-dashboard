import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { GYM_TABLES } from "@/lib/programTracker/db";
import { requireSection } from "@/lib/requireLogin";

/** Merges one agenda item's text into meetings.notes atomically via gym_merge_meeting_note (same fix the standalone site used for its identical save race), so two people saving different boxes here can't clobber each other either. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;
  const { id } = await params;

  const body = (await request.json()) as { idx: number; text: string };
  if (typeof body.idx !== "number") return NextResponse.json({ error: "idx is required" }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gym_merge_meeting_note", {
    p_meeting_id: id,
    p_idx: String(body.idx),
    p_text: body.text ?? "",
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;
  const { id } = await params;

  const supabase = await createClient();
  const { error } = await supabase.from(GYM_TABLES.meetings).delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
