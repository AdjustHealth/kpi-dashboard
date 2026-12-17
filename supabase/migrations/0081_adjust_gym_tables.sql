-- Adjust Gym moves into this database.
--
-- Until now Adjust Gym read and wrote the retired standalone Program
-- Tracker's own Supabase project (members / archive / meetings) through a
-- service_role key, so none of its data was covered by this database's RLS
-- and none of it could be joined to providers, Nookal data or anything else.
-- These tables replace that bridge one-for-one, so every Adjust Gym page
-- keeps behaving exactly as before. Data is copied across once with
-- scripts/copy-gym-data.mjs (see docs/gym-cutover.md) — ids are preserved.
--
-- What's new compared with the old tables:
--   * gym_members.cancelled_at — "Remove from tracker" now marks a member
--     cancelled instead of deleting the row, so a returning member keeps
--     their history. Old cancelled members are recreated from their
--     cancelled archive snapshot by the copy script.
--   * Optional email / phone / date_of_birth — needed to match members to
--     LUMIN athletes and Nookal patients safely (not on name alone).
--   * gym_coaches — coaches become rows (with an optional login email and
--     link to providers) instead of a guess from the login email.
--   * gym_member_external_ids — one confirmed LUMIN / Nookal / Glofox id
--     per member per system, for the integrations that follow.
--   * gym_audit_log — who changed which member, when, and what.
--
-- Access: everything is behind the existing "adjust_gym" section grant
-- (can_access_section includes directors). Members can't be deleted at all
-- through a user session — cancelling is the only way out.

-- ============================================================
-- Coaches
-- ============================================================
create table gym_coaches (
  name text primary key,
  -- Exact login email for "My List" — falls back to the old first-name
  -- guess (lib/programTracker/coach.ts) while this is blank. Stored
  -- lower-case; the app lower-cases the login email before matching.
  login_email text unique check (login_email = lower(login_email)),
  provider_id uuid references providers(id) on delete set null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into gym_coaches (name, sort_order) values
  ('Dean', 1), ('Sam', 2), ('Wilson', 3), ('Michael', 4), ('Lachlan', 5);

-- ============================================================
-- Members
-- ============================================================
create table gym_members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  coach text references gym_coaches(name) on update cascade,
  type text,
  status text check (status in ('Active', 'Hold', 'Cancelled')),
  block_start date,
  block_weeks integer not null default 4,
  next_due date,
  -- Stored for parity with the old table only; every read recomputes it
  -- (it depends on today's date).
  due_status text,
  notes text,
  hold_start date,
  hold_weeks integer,
  email text,
  phone text,
  date_of_birth date,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'Cancelled') = (cancelled_at is not null))
);

create index gym_members_coach_idx on gym_members (coach) where cancelled_at is null;
create index gym_members_current_idx on gym_members (cancelled_at);

-- ============================================================
-- Archive — snapshots taken on "✓ Done" (block_complete) and on cancel.
-- member_id deliberately has no foreign key: these are historical
-- snapshots, and some old rows point at members the standalone tracker
-- hard-deleted.
-- ============================================================
create table gym_archive (
  id uuid primary key default gen_random_uuid(),
  member_id uuid,
  name text not null,
  coach text,
  type text,
  status text,
  block_start date,
  block_weeks integer,
  next_due date,
  notes text,
  archived_at timestamptz not null default now(),
  archive_type text not null check (archive_type in ('block_complete', 'cancelled'))
);

create index gym_archive_type_idx on gym_archive (archive_type, archived_at desc);
create index gym_archive_member_idx on gym_archive (member_id);

-- ============================================================
-- Weekly gym meeting notes — notes is { "<agenda index>": "<text>" }.
-- ============================================================
create table gym_meetings (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null,
  notes jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index gym_meetings_date_idx on gym_meetings (meeting_date desc);

-- ============================================================
-- External system ids — confirmed by a staff member, never guessed.
-- ============================================================
create table gym_member_external_ids (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references gym_members(id) on delete cascade,
  system text not null check (system in ('lumin', 'nookal', 'glofox')),
  external_id text not null,
  confirmed_by text,
  confirmed_at timestamptz not null default now(),
  unique (system, external_id),
  unique (member_id, system)
);

-- ============================================================
-- Change history
-- ============================================================
create table gym_audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid,
  action text not null,
  changed_by text,
  changed_at timestamptz not null default now(),
  old_row jsonb,
  new_row jsonb
);

create index gym_audit_log_row_idx on gym_audit_log (row_id, changed_at desc);

-- security definer so writing history never depends on the caller having
-- insert rights on gym_audit_log (nobody does — it's append-only via this).
create or replace function gym_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into gym_audit_log (table_name, row_id, action, changed_by, old_row, new_row)
  values (
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    lower(tg_op),
    coalesce(auth.email(), 'system'),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger gym_members_audit after insert or update or delete on gym_members
  for each row execute function gym_audit();
create trigger gym_member_external_ids_audit after insert or update or delete on gym_member_external_ids
  for each row execute function gym_audit();

-- ============================================================
-- Atomic actions (security invoker: RLS still applies to the caller)
-- ============================================================

-- Merge one agenda box into a meeting's notes in a single UPDATE, so two
-- people saving different boxes can't overwrite each other. Same fix the
-- standalone tracker's merge_meeting_note applied.
create or replace function gym_merge_meeting_note(p_meeting_id uuid, p_idx text, p_text text)
returns gym_meetings
language plpgsql security invoker set search_path = public as $$
declare
  result gym_meetings;
begin
  update gym_meetings
  set notes = jsonb_set(coalesce(notes, '{}'::jsonb), array[p_idx], to_jsonb(p_text), true)
  where id = p_meeting_id
  returning * into result;
  if not found then
    raise exception 'meeting not found';
  end if;
  return result;
end;
$$;

-- "✓ Done": snapshot the finished block and roll the member onto the next
-- one in one transaction. Dates are computed by the app (clinic timezone,
-- lib/programTracker/date.ts) and passed in.
create or replace function gym_complete_block(p_member_id uuid, p_new_start date, p_new_next_due date, p_new_due_status text)
returns gym_members
language plpgsql security invoker set search_path = public as $$
declare
  m gym_members;
  result gym_members;
begin
  select * into m from gym_members where id = p_member_id and cancelled_at is null for update;
  if not found then
    raise exception 'member not found';
  end if;

  insert into gym_archive (member_id, name, coach, type, status, block_start, block_weeks, next_due, notes, archive_type)
  values (m.id, m.name, m.coach, m.type, m.status, m.block_start, coalesce(m.block_weeks, 4), m.next_due, m.notes, 'block_complete');

  update gym_members
  set block_start = p_new_start, next_due = p_new_next_due, due_status = p_new_due_status, updated_at = now()
  where id = p_member_id
  returning * into result;
  return result;
end;
$$;

-- "Remove from tracker": snapshot for the Cancelled page, then mark the
-- member cancelled (never deleted).
create or replace function gym_cancel_member(p_member_id uuid)
returns gym_members
language plpgsql security invoker set search_path = public as $$
declare
  m gym_members;
  result gym_members;
begin
  select * into m from gym_members where id = p_member_id and cancelled_at is null for update;
  if not found then
    raise exception 'member not found';
  end if;

  insert into gym_archive (member_id, name, coach, type, status, block_start, block_weeks, next_due, notes, archive_type)
  values (m.id, m.name, m.coach, m.type, 'Cancelled', m.block_start, m.block_weeks, m.next_due, m.notes, 'cancelled');

  update gym_members
  set status = 'Cancelled', cancelled_at = now(), updated_at = now()
  where id = p_member_id
  returning * into result;
  return result;
end;
$$;

-- ============================================================
-- Row-level security — the "adjust_gym" section grant (directors always).
-- ============================================================
alter table gym_coaches enable row level security;
alter table gym_members enable row level security;
alter table gym_archive enable row level security;
alter table gym_meetings enable row level security;
alter table gym_member_external_ids enable row level security;
alter table gym_audit_log enable row level security;

create policy "gym read" on gym_coaches for select using (can_access_section('adjust_gym'));
create policy "directors insert" on gym_coaches for insert with check (is_director_user());
create policy "directors update" on gym_coaches for update using (is_director_user()) with check (is_director_user());
create policy "directors delete" on gym_coaches for delete using (is_director_user());

-- No delete policy: members are cancelled, never deleted.
create policy "gym read" on gym_members for select using (can_access_section('adjust_gym'));
create policy "gym insert" on gym_members for insert with check (can_access_section('adjust_gym'));
create policy "gym update" on gym_members for update using (can_access_section('adjust_gym')) with check (can_access_section('adjust_gym'));

-- Append-only history of blocks and cancellations.
create policy "gym read" on gym_archive for select using (can_access_section('adjust_gym'));
create policy "gym insert" on gym_archive for insert with check (can_access_section('adjust_gym'));

create policy "gym read" on gym_meetings for select using (can_access_section('adjust_gym'));
create policy "gym insert" on gym_meetings for insert with check (can_access_section('adjust_gym'));
create policy "gym update" on gym_meetings for update using (can_access_section('adjust_gym')) with check (can_access_section('adjust_gym'));
create policy "gym delete" on gym_meetings for delete using (can_access_section('adjust_gym'));

create policy "gym read" on gym_member_external_ids for select using (can_access_section('adjust_gym'));
create policy "gym insert" on gym_member_external_ids for insert with check (can_access_section('adjust_gym'));
create policy "gym update" on gym_member_external_ids for update using (can_access_section('adjust_gym')) with check (can_access_section('adjust_gym'));
create policy "gym delete" on gym_member_external_ids for delete using (can_access_section('adjust_gym'));

-- Read-only for staff; rows are only ever written by gym_audit().
create policy "gym read" on gym_audit_log for select using (can_access_section('adjust_gym'));
