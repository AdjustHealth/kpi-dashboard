import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireSection } from "@/lib/requireLogin";
import { addWeeks, calcDueStatus, nextMonday, effectiveStatus } from "@/lib/programTracker/date";
import { GYM_TABLES } from "@/lib/programTracker/db";
import { Member } from "@/lib/programTracker/types";

/**
 * "✓ Done": archives the current block, then rolls block_start to next
 * Monday and next_due forward. The archive + roll happen in one transaction
 * (gym_complete_block), so a failure can never leave one without the other.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;
  const { id } = await params;

  const supabase = await createClient();
  const { data: member, error: fetchError } = await supabase
    .from(GYM_TABLES.members)
    .select("*")
    .eq("id", id)
    .is("cancelled_at", null)
    .maybeSingle();
  if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 500 });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const m = member as Member;

  const weeks = m.block_weeks || 4;
  const newStart = nextMonday();
  const newNextDue = addWeeks(newStart, weeks);
  const newDueStatus = calcDueStatus(newNextDue, effectiveStatus(m), null);

  const { data, error } = await supabase.rpc("gym_complete_block", {
    p_member_id: id,
    p_new_start: newStart,
    p_new_next_due: newNextDue,
    p_new_due_status: newDueStatus,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ data });
}
