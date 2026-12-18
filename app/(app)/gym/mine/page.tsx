import { PageHeader } from "@/components/nav/PageHeader";
import { MyWeek } from "@/components/programTracker/MyWeek";
import { createClient } from "@/lib/supabase/server";
import { coachNameForUser } from "@/lib/programTracker/coach";
import { withLiveDueStatus } from "@/lib/programTracker/summary";
import { createProgramTrackerAdminClient } from "@/lib/programTracker/supabaseAdmin";
import { Member } from "@/lib/programTracker/types";
import { requireSection } from "@/lib/auth/access";

export default async function MyListPage() {
  await requireSection("adjust_gym");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const coach = coachNameForUser(user?.email);

  let data: Member[] | null = [];
  let error: { message: string } | null = null;
  if (coach) {
    try {
      const res = await createProgramTrackerAdminClient().from("members").select("*").eq("coach", coach);
      data = res.data as unknown as Member[] | null;
      error = res.error;
    } catch (e) {
      error = { message: e instanceof Error ? e.message : "Unknown error" };
    }
  }

  const members = withLiveDueStatus((data ?? []) as Member[]);

  return (
    <>
      <PageHeader title="My week" subtitle={coach ? "What needs programming, and who's coming back from hold." : undefined} showWeekSelector={false} />
      {!coach ? (
        <p className="p-8 text-sm text-muted">
          Couldn&apos;t match your login to a coach name. If you are a coach, let Michael know so your login can be linked to your name.
        </p>
      ) : error ? (
        <p className="p-8 text-sm text-danger">Could not load members: {error.message}</p>
      ) : (
        <MyWeek initialMembers={members} coach={coach} />
      )}
    </>
  );
}
