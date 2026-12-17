import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireSection } from "@/lib/requireLogin";
import { addWeeks, calcDueStatus, holdEndOf, effectiveStatus } from "@/lib/programTracker/date";
import { GYM_TABLES } from "@/lib/programTracker/db";
import { MemberInput, isEditableStatus } from "@/lib/programTracker/types";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;
  const { id } = await params;

  const body = (await request.json()) as MemberInput;
  if (!body.name?.trim()) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  if (!isEditableStatus(body.status)) return NextResponse.json({ error: "Status must be Active or Hold" }, { status: 400 });

  const weeks = body.block_weeks || 4;
  const nextDue = body.block_start ? addWeeks(body.block_start, weeks) : null;
  const holdStart = body.status === "Hold" ? body.hold_start || null : null;
  const holdWeeks = body.status === "Hold" ? body.hold_weeks : null;
  const dueStatus = calcDueStatus(
    nextDue,
    effectiveStatus({ status: body.status, hold_start: holdStart }),
    holdEndOf({ hold_start: holdStart, hold_weeks: holdWeeks })
  );

  // Only the fields the edit form owns — email/phone/date_of_birth and
  // cancellation are never touched by this save.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(GYM_TABLES.members)
    .update({
      name: body.name.trim(),
      coach: body.coach || null,
      type: body.type || null,
      status: body.status,
      block_start: body.block_start || null,
      block_weeks: weeks,
      next_due: nextDue,
      due_status: dueStatus,
      hold_start: holdStart,
      hold_weeks: holdWeeks,
      notes: body.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .is("cancelled_at", null)
    .select()
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Member not found" }, { status: 404 });

  return NextResponse.json({ data });
}
