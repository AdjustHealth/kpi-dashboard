-- GoHighLevel integration — Phase 1 (see lib/highlevel/*): lead counts and
-- Meta/Google ad spend pulled from GoHighLevel's API on a schedule, surfaced
-- on the new Marketing section. Deliberately NOT attempting lead->booking
-- matching or revenue/profit here — those need a phone-matching strategy
-- and business-formula sign-off from the director first (see lib/providerCalc.ts's
-- Bonus Tier comment for why this codebase never guesses a money formula).
--
-- highlevel_leads keeps phone_normalized from day one even though nothing
-- reads it yet, so that Phase 2 matching work doesn't need a second
-- ingestion pass once a matching strategy is agreed.
create table highlevel_leads (
  id text primary key, -- GoHighLevel contact id
  first_name text,
  last_name text,
  email text,
  phone text,
  -- Digits only, no country code formatting/punctuation — GoHighLevel's own
  -- phone field already comes back E.164 (+61...), but normalizing here too
  -- means a future Nookal-side join doesn't have to special-case this table.
  phone_normalized text,
  lead_type text,
  source text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  date_added timestamptz not null,
  synced_at timestamptz not null default now()
);

create index highlevel_leads_date_added_idx on highlevel_leads (date_added);
create index highlevel_leads_phone_normalized_idx on highlevel_leads (phone_normalized);

-- One row per campaign per week (Sun-Sat, keyed by Saturday — same
-- week_ending convention as every other weekly table in this app, see
-- lib/week.ts). GoHighLevel's own campaign-reporting endpoint returns
-- totals for whatever date range is requested rather than a daily series,
-- so the sync job requests one week at a time and stores that week's
-- totals directly — no separate daily-to-weekly aggregation step needed.
create table highlevel_ad_stats (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('meta', 'google')),
  account_id text not null,
  campaign_id text not null,
  campaign_name text,
  week_ending date not null,
  impressions integer,
  clicks integer,
  spend numeric(12, 2),
  conversions numeric,
  currency text,
  synced_at timestamptz not null default now(),
  unique (platform, account_id, campaign_id, week_ending)
);

create index highlevel_ad_stats_week_idx on highlevel_ad_stats (week_ending);
create index highlevel_ad_stats_campaign_idx on highlevel_ad_stats (platform, campaign_id);

alter table highlevel_leads enable row level security;
alter table highlevel_ad_stats enable row level security;

-- Sync job writes via the service-role admin client (see
-- lib/supabase/admin.ts), which bypasses RLS entirely — these policies only
-- govern ordinary logged-in sessions, same split as every other
-- section-gated table in this app (e.g. training_plan, 0077_training_plan.sql).
create policy "section can read highlevel leads" on highlevel_leads
  for select using (can_access_section('marketing'));
create policy "directors write highlevel leads" on highlevel_leads
  for insert with check (is_director_user());
create policy "directors update highlevel leads" on highlevel_leads
  for update using (is_director_user()) with check (is_director_user());
create policy "directors delete highlevel leads" on highlevel_leads
  for delete using (is_director_user());

create policy "section can read highlevel ad stats" on highlevel_ad_stats
  for select using (can_access_section('marketing'));
create policy "directors write highlevel ad stats" on highlevel_ad_stats
  for insert with check (is_director_user());
create policy "directors update highlevel ad stats" on highlevel_ad_stats
  for update using (is_director_user()) with check (is_director_user());
create policy "directors delete highlevel ad stats" on highlevel_ad_stats
  for delete using (is_director_user());
