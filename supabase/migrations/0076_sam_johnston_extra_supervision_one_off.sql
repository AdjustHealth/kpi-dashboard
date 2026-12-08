-- Sam covered an extra 2hrs of gym supervision the week ending 5 Dec 2026
-- ($109/hr x 2hrs = $218), on top of his standing $218/week
-- (weekly_turnover_addition, migration 0075) -- a one-off, not a change to
-- that standing amount. See weekly_turnover_one_off in lib/providerCalc.ts.
-- jsonb_set + coalesce so a later one-off for a different week merges in
-- alongside this one instead of overwriting it.
alter table providers disable trigger providers_restrict_director_only_columns;

update providers
set targets = jsonb_set(
  targets,
  '{weekly_turnover_one_off}',
  coalesce(targets->'weekly_turnover_one_off', '{}'::jsonb) || '{"2026-12-05": 218}'::jsonb
)
where name = 'Sam Johnston';

alter table providers enable trigger providers_restrict_director_only_columns;
