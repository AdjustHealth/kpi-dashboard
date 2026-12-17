import { PageHeader } from "@/components/nav/PageHeader";
import { MembersTable } from "@/components/programTracker/MembersTable";
import { createClient } from "@/lib/supabase/server";
import { coachNameForLogin, currentMembersQuery, withLiveDueStatus } from "@/lib/programTracker/db";
import { Member } from "@/lib/programTracker/types";
import { requireSection } from "@/lib/auth/access";

export default async function MyListPage() {
  await requireSection("adjust_gym");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const coach = await coachNameForLogin(supabase, user?.email);

  let data: Member[] | null = [];
  let error: { message: string } | null = null;
  if (coach) {
    try {
      const res = await currentMembersQuery(supabase).eq("coach", coach);
      data = res.data as unknown as Member[] | null;
      error = res.error;
    } catch (e) {
      error = { message: e instanceof Error ? e.message : "Unknown error" };
    }
  }

  const members = withLiveDueStatus((data ?? []) as Member[]);

  return (
    <>
      <PageHeader title="My List" subtitle={coach ? `Members assigned to ${coach}.` : undefined} showWeekSelector={false} />
      <div className="p-8">
        {!coach ? (
          <p className="text-sm text-muted">
            Couldn&apos;t match your login to a coach name on the Program Tracker. If you are a coach, let Michael know so this can be pointed at the
            right name.
          </p>
        ) : error ? (
          <p className="text-sm text-danger">Could not load members: {error.message}</p>
        ) : (
          <MembersTable initialMembers={members} coach={coach} />
        )}
      </div>
    </>
  );
}
