# Adjust Gym cutover: Program Tracker database → main database

Adjust Gym used to read and write the retired Program Tracker's own Supabase
project. This change moves its data into this app's main database
(`supabase/migrations/0081_adjust_gym_tables.sql`). Staff see no difference.

Plan about 30 minutes, outside gym meeting times. Nobody should edit Adjust
Gym between steps 3 and 6.

## Before you start

- The old Program Tracker website (adjust-programming.netlify.app) is offline,
  so only Adjust Health OS can change gym data.
- You have the four values the copy script needs. Put them in `.env.local`
  (never commit it):
  - `PROGRAM_TRACKER_SUPABASE_URL` and `PROGRAM_TRACKER_SUPABASE_SERVICE_ROLE_KEY`:
    the old project, from its Project Settings → API (or the current Vercel
    environment variables)
  - `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: the main project

## Steps

1. **Back up the old data.** In the old project's Supabase dashboard, export
   `members`, `archive` and `meetings` to CSV (Table Editor → Export) and keep
   the files somewhere private.
2. **Create the new tables.** In the main project's SQL Editor, run all of
   `supabase/migrations/0081_adjust_gym_tables.sql`, then all of
   `supabase/migrations/0082_gym_weekly_snapshots.sql`. Nothing reads these
   tables yet, so this is safe while the current version is live.
3. **Dry run.** `node --env-file=.env.local scripts/copy-gym-data.mjs`
   It only reads. It prints the row counts and lists any rows that would not
   fit (for example an unreadable date). Fix those in the old project and run
   it again until it reports no problems.
4. **Copy.** `node --env-file=.env.local scripts/copy-gym-data.mjs --apply`
   It copies everything with the same ids, then checks that every member,
   archive row and meeting arrived and that the number of current members
   matches. It must end with "Check passed". It is safe to run again.
5. **Deploy this branch** (merge it, so Vercel redeploys).
6. **Spot-check in Adjust Health OS:** the Members count, one coach's My List,
   the Dashboard's paid members, the Cancelled and Block history tabs on
   Members, last week's meeting notes, and the
   Paid Gym Members tile on Revenue. Edit one member's notes and save it.
7. **Remove the old connection.** Delete `PROGRAM_TRACKER_SUPABASE_URL` and
   `PROGRAM_TRACKER_SUPABASE_SERVICE_ROLE_KEY` from Vercel's environment
   variables. The app no longer uses them.
8. **Retire the old project.** Leave it untouched for 30 days in case anything
   needs checking, then pause or delete it in Supabase.

## If something goes wrong

- **Before step 5:** nothing has changed for staff. The new tables can be
  emptied and the copy run again.
- **After step 5:** redeploy the previous version in Vercel (Deployments →
  previous deployment → Promote). It reads the old database, which the copy
  never wrote to. Any edits made in the meantime would need re-entering.

## What changed for the data

- Cancelling a member ("Remove from tracker") now keeps their record, marked
  cancelled, instead of deleting it. Members the old tracker deleted are
  recreated as cancelled records from their cancellation snapshot.
- New optional member fields (email, phone, date of birth) are ready for
  matching members to LUMIN and Nookal. They are not on the edit form yet.
- Coaches are stored in `gym_coaches`. Fill in each coach's `login_email`
  (lower-case) so My List matches them exactly rather than guessing from
  their email address.
- Every change to a member is recorded in `gym_audit_log`.
