-- Adjust Gym: one row per clinic week (keyed by its Saturday "week ending",
-- same as weekly_kpis) holding the paid-member count and the headline counts
-- behind it, so the Gym Dashboard can show "vs last week" and a trend line.
--
-- There's no scheduled job in this app, so a week's row is written (and kept
-- up to date) whenever the Gym Dashboard, Revenue page or Senior Physio page
-- reads the live paid count. The row therefore holds the last count seen in
-- that week. A week nobody opened any of those pages simply has no row.
--
-- Written only by the server (service role), read by anyone with the
-- adjust_gym grant. Stands on its own: it doesn't need 0081.

create table if not exists public.gym_weekly_snapshots (
  week_ending date primary key,
  paid int not null check (paid >= 0),
  active int not null check (active >= 0),
  on_hold int not null check (on_hold >= 0),
  paid_by_type jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now()
);

alter table public.gym_weekly_snapshots enable row level security;

drop policy if exists gym_weekly_snapshots_select on public.gym_weekly_snapshots;
create policy gym_weekly_snapshots_select on public.gym_weekly_snapshots
  for select to authenticated
  using (public.can_access_section('adjust_gym'));
-- No insert/update/delete policies: only the service role writes here.
