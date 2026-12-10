-- Clinical Training Plan — scheduling what's coming up (which topic, run by
-- which trainer, for which group) ahead of time, separate from
-- training_completions (0044_clinical_training.sql), which only records
-- what's already happened. Michael/Marcio/Sam rotate through running the
-- weekly groups, plus Michael separately runs Senior Physio — this is the
-- "which topic is next and who's doing what" planning board for that.
--
-- topic_id links to the existing curriculum when the planned session is one
-- of its topics (keeping planning and the completion log in sync); topic_text
-- covers anything not yet in that list, or extra detail alongside a linked
-- topic. Both nullable, neither required, so a week can be planned with just
-- a trainer assigned and the topic decided later.
create table training_plan (
  id uuid primary key default gen_random_uuid(),
  week_ending date not null,
  training_group text not null check (training_group in ('new_grad', 'associate', 'senior_physio', 'ep', 'massage')),
  topic_id uuid references training_topics(id) on delete set null,
  topic_text text,
  trainer_provider_id uuid references providers(id) on delete set null,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index training_plan_week_idx on training_plan (week_ending);
create index training_plan_group_idx on training_plan (training_group);

create trigger training_plan_set_updated_at before update on training_plan
  for each row execute function set_updated_at();

alter table training_plan enable row level security;

-- Same split as training_topics/training_completions: anyone with the
-- clinical_training section grant can see the plan, but only a director can
-- write it — this is Michael's own planning tool, same trust level as the
-- rest of Clinical Training's write access.
create policy "section can read training plan" on training_plan
  for select using (can_access_section('clinical_training'));
create policy "directors insert training plan" on training_plan
  for insert with check (is_director_user());
create policy "directors update training plan" on training_plan
  for update using (is_director_user()) with check (is_director_user());
create policy "directors delete training plan" on training_plan
  for delete using (is_director_user());
