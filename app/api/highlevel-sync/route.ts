import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccessContext } from "@/lib/auth/access";
import { syncLeadsSince, syncAdStatsForWeek } from "@/lib/highlevel/sync";
import { defaultWeekEnding, shiftWeek } from "@/lib/week";

/** Either a Vercel Cron request carrying the shared secret, or a logged-in
 * director triggering a manual sync from the Marketing page — a cron
 * request has no session/cookies at all, so this can't rely on RLS or
 * requireDirector()'s redirect-on-failure the way page-bound routes do. */
async function authorized(request: NextRequest): Promise<boolean> {
  const secret = process.env.HIGHLEVEL_SYNC_SECRET;
  if (secret && request.headers.get("authorization") === `Bearer ${secret}`) return true;
  const { isDirector } = await getAccessContext();
  return isDirector;
}

function weekStart(weekEnding: string): string {
  const d = new Date(`${weekEnding}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return d.toISOString().slice(0, 10);
}

/**
 * Incremental sync, meant to be hit on a recurring Vercel Cron schedule
 * (see vercel.json): leads from the last 7 days (upsert is idempotent, so
 * overlapping the previous run's window is deliberate — catches any lead
 * whose dateAdded lagged behind when it actually synced), plus ad stats for
 * the current week-to-date and the week before it (so a week already
 * synced picks up any late-attributed conversions/spend corrections before
 * it's considered final).
 */
export async function GET(request: NextRequest) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  const supabase = createAdminClient();
  const currentWeekEnding = defaultWeekEnding();
  const previousWeekEnding = shiftWeek(currentWeekEnding, -1);
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);

  try {
    const leads = await syncLeadsSince(supabase, sevenDaysAgo.toISOString());
    const weeks = await Promise.all(
      [previousWeekEnding, currentWeekEnding].map(async (weekEnding) => ({
        weekEnding,
        stats: await syncAdStatsForWeek(supabase, weekStart(weekEnding), weekEnding, weekEnding),
      }))
    );
    return NextResponse.json({ leads, weeks });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 500 });
  }
}

/**
 * Manual backfill for a specific past week — director-only (no cron-secret
 * path), used to seed historical ad-stats history after first connecting
 * GoHighLevel, since the GET cron sync only ever looks at the current and
 * previous week.
 */
export async function POST(request: NextRequest) {
  const { isDirector } = await getAccessContext();
  if (!isDirector) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  const { week_ending } = (await request.json()) as { week_ending?: string };
  if (!week_ending) return NextResponse.json({ error: "week_ending is required" }, { status: 400 });

  const supabase = createAdminClient();
  try {
    const stats = await syncAdStatsForWeek(supabase, weekStart(week_ending), week_ending, week_ending);
    return NextResponse.json({ week_ending, stats });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 500 });
  }
}
