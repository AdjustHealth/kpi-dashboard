import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireSection } from "@/lib/requireLogin";

/**
 * "Remove from tracker": snapshots the member for the Cancelled page and
 * marks them cancelled, in one transaction (gym_cancel_member). The member
 * row is kept — never deleted — so their history stays linked if they return.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireSection("adjust_gym");
  if (unauthorized) return unauthorized;
  const { id } = await params;

  const supabase = await createClient();
  const { error } = await supabase.rpc("gym_cancel_member", { p_member_id: id });
  if (error) {
    const notFound = error.message.includes("member not found");
    return NextResponse.json({ error: notFound ? "Member not found" : error.message }, { status: notFound ? 404 : 500 });
  }

  return NextResponse.json({ ok: true });
}
