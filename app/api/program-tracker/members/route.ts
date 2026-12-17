import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireSection } from "@/lib/requireLogin";
import { addWeeks, calcDueStatus, holdEndOf, effectiveStatus } from "@/lib/programTracker/date";
import { GYM_TABLES, currentMembersQuery, withLiveDueStatus } from "@/lib/programTracker/db";
import { Member, MemberInput, isEditableStatus } from "@/lib/programTracker/types";

export async function GET(request: NextRequest) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;

  const coach = request.nextUrl.searchParams.get("coach");
  const supabase = await createClient();
  let query = currentMembersQuery(supabase);
  if (coach) query = query.eq("coach", coach);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ data: withLiveDueStatus((data ?? []) as unknown as Member[]) });
}

export async function POST(request: NextRequest) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;

  const body = (await request.json()) as MemberInput;
  if (!body.name?.trim()) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  if (!isEditableStatus(body.status)) return NextResponse.json({ error: "Status must be Active or Hold" }, { status: 400 });

  const weeks = body.block_weeks || 4;
  const computedNextDue = body.block_start ? addWeeks(body.block_start, weeks) : null;
  const holdStart = body.status === "Hold" ? body.hold_start || null : null;
  const holdWeeks = body.status === "Hold" ? body.hold_weeks : null;
  const dueStatus = calcDueStatus(
    computedNextDue,
    effectiveStatus({ status: body.status, hold_start: holdStart }),
    holdEndOf({ hold_start: holdStart, hold_weeks: holdWeeks })
  );

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(GYM_TABLES.members)
    .insert({
      name: body.name.trim(),
      coach: body.coach || null,
      type: body.type || null,
      status: body.status,
      block_start: body.block_start || null,
      block_weeks: weeks,
      next_due: computedNextDue,
      due_status: dueStatus,
      hold_start: holdStart,
      hold_weeks: holdWeeks,
      notes: body.notes?.trim() || null,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ data });
}
