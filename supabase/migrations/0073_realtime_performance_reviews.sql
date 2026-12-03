-- Let multiple people filling in the same Performance Review at once (e.g.
-- the director and the provider themselves, each typing in different boxes)
-- see each other's saves live, instead of one overwriting the other's work
-- on the next autosave — same pattern as provider_weekly (migration 0011).
-- Full replica identity is required for Realtime to include the whole
-- updated row (not just the changed columns) in its change payload.
alter table performance_reviews replica identity full;
alter publication supabase_realtime add table performance_reviews;
