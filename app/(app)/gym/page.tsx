import { PageHeader } from "@/components/nav/PageHeader";
import { MembersTable } from "@/components/programTracker/MembersTable";
import { createClient } from "@/lib/supabase/server";
import { currentMembersQuery } from "@/lib/programTracker/db";
import { calcDueStatus, holdEndOf, effectiveStatus } from "@/lib/programTracker/date";
import { Member } from "@/lib/programTracker/types";
import { requireSection } from "@/lib/auth/access";

export default async function GymAllMembersPage() {
  await requireSection("adjust_gym");
  let data: Member[] | null = null;
  let error: { message: string } | null = null;
  try {
    const supabase = await createClient();
    const res = await currentMembersQuery(supabase);
    data = res.data as unknown as Member[] | null;
    error = res.error;
  } catch (e) {
    error = { message: e instanceof Error ? e.message : "Unknown error" };
  }

  const members: Member[] = ((data ?? []) as Member[]).map((m) => ({ ...m, due_status: calcDueStatus(m.next_due, effectiveStatus(m), holdEndOf(m)) }));

  return (
    <>
      <PageHeader title="All Members" showWeekSelector={false} />
      <div className="p-8">
        {error ? <p className="text-sm text-danger">Could not load members: {error.message}</p> : <MembersTable initialMembers={members} />}
      </div>
    </>
  );
}
