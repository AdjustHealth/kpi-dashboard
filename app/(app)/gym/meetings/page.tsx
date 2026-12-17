import { PageHeader } from "@/components/nav/PageHeader";
import { MeetingNotes } from "@/components/programTracker/MeetingNotes";
import { createClient } from "@/lib/supabase/server";
import { GYM_TABLES } from "@/lib/programTracker/db";
import { Meeting } from "@/lib/programTracker/types";
import { requireSection } from "@/lib/auth/access";

export default async function MeetingsPage() {
  await requireSection("adjust_gym");
  let data: Meeting[] | null = null;
  let error: { message: string } | null = null;
  try {
    const supabase = await createClient();
    const res = await supabase.from(GYM_TABLES.meetings).select("*").order("meeting_date", { ascending: false });
    data = res.data as Meeting[] | null;
    error = res.error;
  } catch (e) {
    error = { message: e instanceof Error ? e.message : "Unknown error" };
  }

  return (
    <>
      <PageHeader title="Meeting Notes" showWeekSelector={false} />
      <div className="p-8">
        {error ? <p className="text-sm text-danger">Could not load meetings: {error.message}</p> : <MeetingNotes initialMeetings={(data ?? []) as Meeting[]} />}
      </div>
    </>
  );
}
