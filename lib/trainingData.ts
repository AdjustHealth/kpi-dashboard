import { createClient } from "@/lib/supabase/server";
import { TrainingGroupId, TRAINING_GROUPS, providersInTrainingGroup, isExcludedFromTraining, PHYSIO_TRACK_GROUPS, isPhysioTrackProvider } from "@/lib/trainingGroup";
import { Provider } from "@/lib/types";

export interface TrainingTopic {
  id: string;
  training_group: TrainingGroupId;
  category: string | null;
  name: string;
  description: string | null;
  sort_order: number;
}

export interface TrainingCompletion {
  id: string;
  topic_id: string;
  provider_id: string;
  completed_at: string;
  marked_by: string | null;
  note: string | null;
}

/** A topic's category, in first-seen (sort_order) order — "no category" topics (none seeded today) sort last under a null key. */
export function groupTopicsByCategory(topics: TrainingTopic[]): { category: string | null; topics: TrainingTopic[] }[] {
  const sorted = [...topics].sort((a, b) => a.sort_order - b.sort_order);
  const order: (string | null)[] = [];
  const byCategory = new Map<string | null, TrainingTopic[]>();
  for (const t of sorted) {
    if (!byCategory.has(t.category)) {
      byCategory.set(t.category, []);
      order.push(t.category);
    }
    byCategory.get(t.category)!.push(t);
  }
  // Null-category topics (cross-cutting, no single home) sort after every named category.
  order.sort((a, b) => (a === null ? 1 : 0) - (b === null ? 1 : 0));
  return order.map((category) => ({ category, topics: byCategory.get(category)! }));
}

export async function getTrainingTopics(group: TrainingGroupId): Promise<TrainingTopic[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("training_topics").select("*").eq("training_group", group).order("sort_order");
  return (data ?? []) as TrainingTopic[];
}

/** Every topic, across every group — what a personal record needs to show a provider's history in a PREVIOUS group they've since moved on from (see getRelevantTrainingGroups below), not just their current one. */
export async function getAllTrainingTopics(): Promise<TrainingTopic[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("training_topics").select("*").order("sort_order");
  return (data ?? []) as TrainingTopic[];
}

/** Every completion for a set of topic ids — fetched in one query so a group detail page doesn't round-trip per topic. */
export async function getCompletionsForTopics(topicIds: string[]): Promise<TrainingCompletion[]> {
  if (topicIds.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("training_completions").select("*").in("topic_id", topicIds);
  return (data ?? []) as TrainingCompletion[];
}

/** Every completion for one provider, across every group — what a personal "My Training" or cross-stream staff record page needs. */
export async function getCompletionsForProvider(providerId: string): Promise<TrainingCompletion[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("training_completions").select("*").eq("provider_id", providerId);
  return (data ?? []) as TrainingCompletion[];
}

/**
 * Which groups a provider's own "My Training" page needs to show — their
 * current group (lib/trainingGroup.ts's trainingGroupForProvider), plus any
 * OTHER group they have at least one completion in. Without this, a New
 * Grad who gets moved to Associate Physio before finishing every New Grad
 * topic would simply lose sight of what's still outstanding there — the
 * page would only ever fetch their current group's topics, so the
 * unfinished ones (and the provider's own completed ones) silently
 * disappear from their own view the moment they're reclassified. Order
 * matches TRAINING_GROUPS (career-progression order), current group first.
 *
 * A physio (current group in PHYSIO_TRACK_GROUPS) additionally sees the
 * WHOLE physio career path — New Grad, Associate, Senior Physio — even for
 * a later stage they have zero completions in yet, same reasoning as
 * rosterForTrainingGroup's PHYSIO_TRACK_GROUPS widening on the
 * director-facing pages: it's one continuous path, so an Associate should
 * be able to see what Senior Physio covers, not just what they've already
 * started. Massage/EP have no such progression, so they keep the narrower
 * current+completions behavior.
 */
export function getRelevantTrainingGroups(currentGroup: TrainingGroupId | null, completions: TrainingCompletion[], allTopics: TrainingTopic[]): TrainingGroupId[] {
  const topicGroupById = new Map(allTopics.map((t) => [t.id, t.training_group]));
  const groupsWithCompletions = new Set(completions.map((c) => topicGroupById.get(c.topic_id)).filter((g): g is TrainingGroupId => g !== undefined));
  if (currentGroup) groupsWithCompletions.add(currentGroup);
  if (currentGroup && PHYSIO_TRACK_GROUPS.includes(currentGroup)) {
    for (const g of PHYSIO_TRACK_GROUPS) groupsWithCompletions.add(g);
  }
  return TRAINING_GROUPS.map((g) => g.id).filter((id) => groupsWithCompletions.has(id));
}

/**
 * Everyone a group's page needs to show as a column.
 *
 * New Graduates, Associate Physio and Senior Physio (lib/trainingGroup.ts's
 * PHYSIO_TRACK_GROUPS) track the SAME full roster of physios regardless of
 * current tier — every New Grad needs to be visible on Associate Physio
 * ahead of next year's promotion, and every Senior already has real history
 * on both earlier curricula. Scoping any of these three to "whoever's tier
 * currently matches" would hide the very people a director needs to see.
 *
 * EP and Massage have no such progression, so they stay scoped to current
 * role PLUS anyone who's moved on (changed role) but has at least one
 * completion recorded against one of this group's topics — without that,
 * a group's "team completion" stat would divide completions against a
 * shrunken current-only roster and could run over 100%. Current members
 * come first (their existing sort_order), then everyone else who has
 * history here, also by sort_order.
 *
 * Michael (or anyone else in lib/trainingGroup.ts's
 * EXCLUDED_TRAINING_FIRST_NAMES) never appears in either case, even if a
 * stray completion exists for him.
 */
export function rosterForTrainingGroup(group: TrainingGroupId, allProviders: Provider[], completionsForGroupTopics: TrainingCompletion[]): Provider[] {
  if (PHYSIO_TRACK_GROUPS.includes(group)) {
    return allProviders.filter(isPhysioTrackProvider).sort((a, b) => a.sort_order - b.sort_order);
  }
  const current = providersInTrainingGroup(allProviders, group);
  const currentIds = new Set(current.map((p) => p.id));
  const providerById = new Map(allProviders.map((p) => [p.id, p]));
  const historicalOnlyIds = [...new Set(completionsForGroupTopics.map((c) => c.provider_id))].filter((id) => !currentIds.has(id));
  const historicalOnly = historicalOnlyIds
    .map((id) => providerById.get(id))
    .filter((p): p is Provider => p !== undefined && !isExcludedFromTraining(p.name))
    .sort((a, b) => a.sort_order - b.sort_order);
  return [...current, ...historicalOnly];
}

/**
 * Topic ids that EVERY provider CURRENTLY in their own group has already
 * completed — the signal the Training Plan's topic picker marks with a
 * green dot, so scheduling "what's next" doesn't need a trip back to the
 * group's own completion sheet to see what's already fully covered.
 * Partially-completed topics (some but not all of the current roster)
 * deliberately don't count — those are exactly the ones still worth
 * scheduling again.
 *
 * Deliberately uses providersInTrainingGroup (current members only), NOT
 * rosterForTrainingGroup's wider physio-track roster — that wider roster
 * exists so a New Grad page can show a not-yet-promoted physio's own
 * progress for context, but it would otherwise mean an Associate topic
 * could never go green until literal brand-new New Grads (who haven't
 * reached Associate content at all) had also completed it. The question
 * here is narrower: has everyone actually sitting in THIS group's training
 * right now finished it — someone who's since moved on to another tier, or
 * hasn't reached this one yet, shouldn't block the dot either way.
 */
export function fullyCompletedTopicIds(allProviders: Provider[], allTopics: TrainingTopic[], allCompletions: TrainingCompletion[]): Set<string> {
  const completedByForTopic = new Map<string, Set<string>>();
  for (const c of allCompletions) {
    if (!completedByForTopic.has(c.topic_id)) completedByForTopic.set(c.topic_id, new Set());
    completedByForTopic.get(c.topic_id)!.add(c.provider_id);
  }

  const currentRosterByGroup = new Map<TrainingGroupId, Provider[]>();
  function currentRosterFor(group: TrainingGroupId): Provider[] {
    let roster = currentRosterByGroup.get(group);
    if (!roster) {
      roster = providersInTrainingGroup(allProviders, group);
      currentRosterByGroup.set(group, roster);
    }
    return roster;
  }

  const result = new Set<string>();
  for (const t of allTopics) {
    const roster = currentRosterFor(t.training_group);
    if (roster.length === 0) continue;
    const completedBy = completedByForTopic.get(t.id) ?? new Set();
    if (roster.every((p) => completedBy.has(p.id))) result.add(t.id);
  }
  return result;
}
