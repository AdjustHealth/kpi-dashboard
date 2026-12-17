// One-off copy of Adjust Gym's data from the retired Program Tracker's own
// Supabase project into this app's database (migration 0081). See
// docs/gym-cutover.md for when and how to run it.
//
//   node --env-file=.env.local scripts/copy-gym-data.mjs           # dry run: reads only, reports what it would do
//   node --env-file=.env.local scripts/copy-gym-data.mjs --apply   # copies, then checks every row arrived
//   node --env-file=.env.local scripts/copy-gym-data.mjs --verify  # only re-runs the check
//
// Needs four environment variables (keep them out of git):
//   PROGRAM_TRACKER_SUPABASE_URL, PROGRAM_TRACKER_SUPABASE_SERVICE_ROLE_KEY  (old project — read only)
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY                      (this app's project)
//
// Safe to run more than once: rows are upserted by their original id.
// Never writes to the old project.

import { createClient } from "@supabase/supabase-js";
import { planCopy, verifyCopy } from "./gymCopyPlan.mjs";

const mode = process.argv.includes("--apply") ? "apply" : process.argv.includes("--verify") ? "verify" : "dry-run";

function env(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing environment variable ${name}. See the comment at the top of this script.`);
    process.exit(1);
  }
  return v;
}

const sourceUrl = env("PROGRAM_TRACKER_SUPABASE_URL");
const targetUrl = env("NEXT_PUBLIC_SUPABASE_URL");
if (sourceUrl.replace(/\/$/, "") === targetUrl.replace(/\/$/, "")) {
  console.error("The old and new Supabase URLs are the same — refusing to run.");
  process.exit(1);
}
const opts = { auth: { persistSession: false } };
const source = createClient(sourceUrl, env("PROGRAM_TRACKER_SUPABASE_SERVICE_ROLE_KEY"), opts);
const target = createClient(targetUrl, env("SUPABASE_SERVICE_ROLE_KEY"), opts);

async function fetchAll(client, table, columns = "*") {
  const rows = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await client.from(table).select(columns).order("id").range(from, from + page - 1);
    if (error) throw new Error(`Reading ${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < page) return rows;
  }
}

async function upsertAll(table, rows, onConflict = "id") {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await target.from(table).upsert(rows.slice(i, i + 500), { onConflict });
    if (error) throw new Error(`Writing ${table}: ${error.message}`);
  }
}

async function readTarget() {
  const members = await fetchAll(target, "gym_members", "id, cancelled_at");
  return {
    memberIds: members.map((m) => m.id),
    currentMemberCount: members.filter((m) => !m.cancelled_at).length,
    archiveIds: (await fetchAll(target, "gym_archive", "id")).map((r) => r.id),
    meetingIds: (await fetchAll(target, "gym_meetings", "id")).map((r) => r.id),
  };
}

async function main() {
  console.log(`Mode: ${mode}`);
  const plan = planCopy({
    members: await fetchAll(source, "members"),
    archive: await fetchAll(source, "archive"),
    meetings: await fetchAll(source, "meetings"),
  });

  console.log("Old database:", plan.stats);
  if (plan.coachesToAdd.length) console.log("Coach names not in the standard list (will be added to gym_coaches as inactive):", plan.coachesToAdd);

  if (plan.problems.length) {
    console.error(`\n${plan.problems.length} problem(s) must be fixed in the old database first:`);
    for (const p of plan.problems) console.error(`  - ${p}`);
    process.exit(1);
  }

  if (mode === "apply") {
    if (plan.coachesToAdd.length) {
      const { error } = await target
        .from("gym_coaches")
        .upsert(plan.coachesToAdd.map((name) => ({ name, active: false, sort_order: 99 })), { onConflict: "name", ignoreDuplicates: true });
      if (error) throw new Error(`Writing gym_coaches: ${error.message}`);
    }
    await upsertAll("gym_members", plan.members);
    await upsertAll("gym_archive", plan.archive);
    await upsertAll("gym_meetings", plan.meetings);
    console.log("\nCopied.");
  }

  if (mode === "dry-run") {
    console.log("\nDry run only — nothing written. Re-run with --apply to copy.");
    return;
  }

  const mismatches = verifyCopy(plan, await readTarget());
  if (mismatches.length) {
    console.error("\nCheck FAILED:");
    for (const m of mismatches) console.error(`  - ${m}`);
    process.exit(1);
  }
  console.log("\nCheck passed: every member, archive row and meeting is in the new database, and the current member counts match.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
