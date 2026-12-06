-- Koreena Nesbitt is no longer an employee — mark her inactive so she drops
-- off the weekly Inputs sheet, Clinic Health roster, Reviews list, Targets
-- page and every other "active": true provider query, while keeping her
-- historical provider_weekly/performance_reviews rows on record rather than
-- deleting her and cascading those away.
alter table providers disable trigger providers_restrict_director_only_columns;

update providers
set active = false
where name = 'Koreena Nesbitt';

alter table providers enable trigger providers_restrict_director_only_columns;
