-- The Training Plan board's groups need to match how the weekly sessions
-- are actually run, not Clinical Training's completion-tracking groups
-- (training_topics/training_completions keep their original 5-group
-- breakdown — only the *planning* grouping changes here). Associate Physio
-- is one curriculum for completion purposes, but is actually run as two
-- separate weekly meeting groups: Group 2 (Wilson & Dean) and Group 3
-- (Tayla & Ilan) — see lib/trainingPlan.ts's TRAINING_PLAN_GROUPS, which
-- maps each planning group back to the right topic list via `topicGroup`.
--
-- Any existing 'associate' rows are reassigned to 'associate_2' as a
-- default — there's no way to tell from the stored data alone which of
-- the two real groups a pre-existing entry was meant for. Move it to
-- Group 3 from the Training Plan board yourself (add it there, remove the
-- old one) if it actually belongs there.
update training_plan set training_group = 'associate_2' where training_group = 'associate';

alter table training_plan drop constraint if exists training_plan_training_group_check;
alter table training_plan add constraint training_plan_training_group_check
  check (training_group in ('new_grad', 'associate_2', 'associate_3', 'senior_physio', 'ep', 'massage'));
