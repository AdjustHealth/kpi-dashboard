-- Sam runs gym supervision sessions worth $109/hr x 2hrs/week = $218/week —
-- real recurring revenue that was never going to show up in the weekly
-- Turnover number typed in from the Nookal billing report, since those
-- sessions aren't billed through Nookal. weekly_turnover_addition (see
-- lib/providerCalc.ts) adds it onto every week's turnover for the Bonus &
-- Growth tracker only, from senior_since (2026-07-01, already set below)
-- forward — never written into the Scorecard's own stored metrics.turnover.
alter table providers disable trigger providers_restrict_director_only_columns;

update providers
set targets = targets || '{"weekly_turnover_addition": 218}'::jsonb
where name = 'Sam Johnston';

alter table providers enable trigger providers_restrict_director_only_columns;
