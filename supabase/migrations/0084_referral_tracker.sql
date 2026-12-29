-- Referral Tracker — replaces the admin team's manual "Referral Tracker"
-- Google Sheet tab (copy every GoHighLevel lead in by hand, then track
-- phone calls/SMS/outcome in spreadsheet cells). Two kinds of row, kept
-- visually/organisationally separate per the director's request, but one
-- table since the follow-up workflow (call, SMS, outcome, overdue) is
-- identical either way:
--   - 'ad_lead': auto-created once per highlevel_leads row by the sync job
--     (lib/highlevel/sync.ts) — never created by hand, and the sync never
--     touches a row again after creating it, so admin's own edits here are
--     never overwritten by a later sync.
--   - 'other_referral': EPC/Medicare, Workcover, DVA, NDIS, direct
--     referrals — anything GoHighLevel never sees. Added and edited by
--     hand, same as the old sheet.
--
-- Deliberately a separate table from highlevel_leads/highlevel_ad_stats,
-- not new columns bolted onto highlevel_leads — the director wants that
-- table left untouched for his own later Nookal-matching analysis.
create table referrals (
  id uuid primary key default gen_random_uuid(),
  highlevel_lead_id text unique references highlevel_leads(id) on delete set null,
  category text not null check (category in ('ad_lead', 'other_referral')),
  -- Copied from the GoHighLevel lead's utm_source at creation time (ad_lead
  -- rows only) — free text rather than a meta/google enum since GoHighLevel's
  -- own utm_source values aren't a fixed, documented set.
  platform text,
  first_name text,
  last_name text,
  phone text,
  phone_normalized text,
  -- What they enquired about (e.g. "Jaw/TMJ", "Youth", "Move Strong") and
  -- what kind of referral/membership it is (e.g. "EPC", "Workcover", "Gym
  -- membership") — both free text, matching the admin team's own existing
  -- vocabulary from the sheet rather than a guessed-at fixed list.
  service text,
  referral_type text,
  referral_date date not null,
  outcome text not null default 'pending' check (outcome in ('pending', 'no_answer', 'booked', 'declined')),
  nookal_client_initials text,
  phone_call_date date,
  -- Admin-set target date for the second follow-up (the sheet's "F/U Wed")
  -- — what the "follow-up overdue" flag on the tracker page checks against.
  follow_up_due_date date,
  follow_up_call_date date,
  -- Deliberately not a column per SMS/call attempt (the old sheet's "SMS 1
  -- sent (initials)" / "SMS 2 sent (initials)" / "F/U phone call
  -- (initials)") — that granularity is exactly the clutter the director
  -- asked to get rid of ("make it modern, really organised and simple").
  -- Notes covers "what was done" in free text; outcome + the two dates
  -- above cover "is this one overdue" without a cell per contact attempt.
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index referrals_referral_date_idx on referrals (referral_date);
create index referrals_category_idx on referrals (category);
create index referrals_outcome_idx on referrals (outcome);

create trigger referrals_set_updated_at before update on referrals
  for each row execute function set_updated_at();

alter table referrals enable row level security;

-- Same split as performance_reviews (0058_security_audit_followups.sql):
-- the admin team needs to create/edit these directly, so read/insert/update
-- are gated by section access rather than director-only; delete stays
-- director-only so a mis-click doesn't lose a lead's history.
create policy "section can read referrals" on referrals
  for select using (can_access_section('referrals'));
create policy "section can insert referrals" on referrals
  for insert with check (can_access_section('referrals'));
create policy "section can update referrals" on referrals
  for update using (can_access_section('referrals')) with check (can_access_section('referrals'));
create policy "directors delete referrals" on referrals
  for delete using (is_director_user());
