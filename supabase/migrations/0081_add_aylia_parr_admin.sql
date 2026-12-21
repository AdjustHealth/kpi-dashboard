-- New admin team member. Targets left at the default '{}' — admin KPI
-- targets come from the shared role_targets row (id = 'admin'), not a
-- per-provider copy (that per-row duplication was the old pre-0010 pattern).
-- No data for prior weeks exists for her either way, so she shows up on the
-- Admin directory, gets her own meeting page, and starts picking up stats
-- (ADMIN_METRIC_FIELDS auto-matched off the Nookal Cancellations report's
-- "Modified User" column, same as every other admin) from whichever week
-- is next filled in onwards — nothing to backfill.
insert into providers (name, role, sort_order)
select 'Aylia Parr', 'admin', (select coalesce(max(sort_order), 0) + 1 from providers where role = 'admin')
where not exists (select 1 from providers where lower(name) = 'aylia parr');
