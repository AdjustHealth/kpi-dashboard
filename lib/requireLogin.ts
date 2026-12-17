import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccessContext, Section } from "@/lib/auth/access";

/**
 * Shared by route handlers — they aren't wrapped by (app)/layout.tsx's login
 * check the way pages are. Routes that bridge into another tool's own
 * database (Assessment Tool) have no RLS to fall back on, so this is their
 * only gate; Adjust Gym's routes use it too, with this database's RLS on the
 * gym tables behind it. The bar is just "logged into kpi-dashboard".
 */
export async function requireLogin(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return null;
}

/**
 * Same bridged-tool reasoning as requireLogin(), plus the business-area
 * check — Adjust Gym and Assessment Tool now each need their own section
 * grant (see migration 0039_section_level_access.sql). For the Assessment
 * Tool this is the only place that's enforced; for Adjust Gym the same grant
 * is also enforced by RLS (migration 0081_adjust_gym_tables.sql).
 */
export async function requireSection(section: Section): Promise<NextResponse | null> {
  const unauthorized = await requireLogin();
  if (unauthorized) return unauthorized;
  const { isDirector, allowedSections } = await getAccessContext();
  if (!isDirector && !allowedSections.includes(section)) {
    return NextResponse.json({ error: "Not authorized for this section" }, { status: 403 });
  }
  return null;
}
