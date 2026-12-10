import { describe, expect, it } from "vitest";
import { groupTopicsByCategory, getRelevantTrainingGroups, rosterForTrainingGroup, fullyCompletedTopicIds, TrainingTopic, TrainingCompletion } from "@/lib/trainingData";
import { Provider } from "@/lib/types";

function provider(overrides: Partial<Provider>): Provider {
  return {
    id: "p1",
    name: "Test Provider",
    role: "physio",
    active: true,
    sort_order: 1,
    specialty_metrics: [],
    targets: {},
    goals: [],
    created_at: "",
    updated_at: "",
    ...overrides,
  } as Provider;
}

function topic(overrides: Partial<TrainingTopic>): TrainingTopic {
  return {
    id: "t1",
    training_group: "new_grad",
    category: null,
    name: "Topic",
    description: null,
    sort_order: 0,
    ...overrides,
  };
}

describe("groupTopicsByCategory", () => {
  it("groups topics by category in sort_order order, each category's own topics also sorted", () => {
    const topics = [
      topic({ id: "a", category: "Spine", name: "Lumbar", sort_order: 10 }),
      topic({ id: "b", category: "Upper Limb", name: "Shoulder", sort_order: 20 }),
      topic({ id: "c", category: "Spine", name: "Cervical", sort_order: 11 }),
    ];
    const grouped = groupTopicsByCategory(topics);
    expect(grouped.map((g) => g.category)).toEqual(["Spine", "Upper Limb"]);
    expect(grouped[0].topics.map((t) => t.name)).toEqual(["Lumbar", "Cervical"]);
    expect(grouped[1].topics.map((t) => t.name)).toEqual(["Shoulder"]);
  });

  it("sorts a null category (cross-cutting topics) after every named category, not by its own sort_order position", () => {
    const topics = [
      topic({ id: "a", category: null, name: "Red Flags", sort_order: 1 }),
      topic({ id: "b", category: "Spine", name: "Lumbar", sort_order: 10 }),
    ];
    const grouped = groupTopicsByCategory(topics);
    expect(grouped.map((g) => g.category)).toEqual(["Spine", null]);
  });

  it("returns an empty array for no topics", () => {
    expect(groupTopicsByCategory([])).toEqual([]);
  });
});

describe("getRelevantTrainingGroups", () => {
  function completion(topicId: string): TrainingCompletion {
    return { id: "c", topic_id: topicId, provider_id: "p", completed_at: "2026-01-01", marked_by: null, note: null };
  }
  const newGradTopic = topic({ id: "ng1", training_group: "new_grad" });
  const associateTopic = topic({ id: "as1", training_group: "associate" });
  const seniorTopic = topic({ id: "sr1", training_group: "senior_physio" });
  const massageTopic = topic({ id: "ma1", training_group: "massage" });
  const allTopics = [newGradTopic, associateTopic, seniorTopic, massageTopic];

  it("a physio sees the WHOLE physio track (New Grad, Associate, Senior Physio) even with zero completions anywhere — they should be able to see what's coming next, not just what they've started", () => {
    expect(getRelevantTrainingGroups("new_grad", [], allTopics)).toEqual(["new_grad", "associate", "senior_physio"]);
  });

  it("keeps a PREVIOUS group's history visible after moving on — the bug this exists to fix: a promoted New Grad's unfinished (or finished) topics must not vanish just because their current group changed (physio-track widening already covers this, but a real completion still must not break it)", () => {
    const groups = getRelevantTrainingGroups("associate", [completion("ng1")], allTopics);
    expect(groups).toEqual(["new_grad", "associate", "senior_physio"]);
  });

  it("orders groups by career progression (TRAINING_GROUPS order), not completion order", () => {
    const groups = getRelevantTrainingGroups("new_grad", [completion("as1")], allTopics);
    expect(groups).toEqual(["new_grad", "associate", "senior_physio"]);
  });

  it("returns an empty array for no current group and no completions", () => {
    expect(getRelevantTrainingGroups(null, [], allTopics)).toEqual([]);
  });

  it("massage/EP have no career-path widening — only their own current group shows, since there's nothing 'coming next' for a single-stage discipline", () => {
    expect(getRelevantTrainingGroups("massage", [], allTopics)).toEqual(["massage"]);
  });

  it("massage/EP still keep a PREVIOUS group's history (e.g. someone who moved from EP into Massage) via the ordinary completions path, just without the physio-track widening", () => {
    const groups = getRelevantTrainingGroups("massage", [completion("ng1")], allTopics);
    expect(groups).toEqual(["new_grad", "massage"]);
  });
});

describe("rosterForTrainingGroup — New Grad/Associate/Senior Physio (PHYSIO_TRACK_GROUPS)", () => {
  it("includes every physio regardless of current tier — one career path, not three separate audiences", () => {
    const imogen = provider({ id: "imogen", name: "Imogen", role: "physio", sort_order: 1, targets: { experience_tier: "new_grad" } });
    const dean = provider({ id: "dean", name: "Dean", role: "physio", sort_order: 2, targets: { experience_tier: "2_5yr" } });
    const nick = provider({ id: "nick", name: "Nick", role: "physio", sort_order: 3, targets: { experience_tier: "senior" } });
    // Viewing New Grad: Dean and Nick show up even though neither is new_grad tier and
    // neither has a single New Grad completion — a New Grad needs to be visible on
    // Associate/Senior ahead of next year's promotion, and a Senior already has real
    // history on both earlier curricula, completions recorded or not.
    expect(rosterForTrainingGroup("new_grad", [imogen, dean, nick], []).map((p) => p.id)).toEqual(["imogen", "dean", "nick"]);
    expect(rosterForTrainingGroup("associate", [imogen, dean, nick], []).map((p) => p.id)).toEqual(["imogen", "dean", "nick"]);
    expect(rosterForTrainingGroup("senior_physio", [imogen, dean, nick], []).map((p) => p.id)).toEqual(["imogen", "dean", "nick"]);
  });

  it("includes senior_physio-role providers too, not just role physio", () => {
    const sam = provider({ id: "sam", name: "Sam", role: "senior_physio", sort_order: 1 });
    expect(rosterForTrainingGroup("senior_physio", [sam], []).map((p) => p.id)).toEqual(["sam"]);
  });

  it("excludes massage/ep roles — not part of the physio career path", () => {
    const erin = provider({ id: "erin", name: "Erin", role: "massage", sort_order: 1 });
    const lachie = provider({ id: "lachie", name: "Lachie", role: "ep", sort_order: 2 });
    expect(rosterForTrainingGroup("new_grad", [erin, lachie], [])).toEqual([]);
  });

  it("never includes Michael, even with a completion on record for him", () => {
    const michael = provider({ id: "michael", name: "Michael", role: "physio", targets: { experience_tier: "new_grad" } });
    expect(rosterForTrainingGroup("new_grad", [michael], [{ id: "c", topic_id: "t1", provider_id: "michael", completed_at: "2026-01-01", marked_by: null, note: null }])).toEqual([]);
  });
});

describe("rosterForTrainingGroup — EP/Massage (no career-path progression)", () => {
  function completion(providerId: string): TrainingCompletion {
    return { id: `c-${providerId}`, topic_id: "t1", provider_id: providerId, completed_at: "2026-01-01", marked_by: null, note: null };
  }

  it("includes current-role members even with no completions", () => {
    const erin = provider({ id: "erin", name: "Erin", role: "massage" });
    expect(rosterForTrainingGroup("massage", [erin], []).map((p) => p.id)).toEqual(["erin"]);
  });

  it("the bug this exists to fix: adds anyone who's changed role but has completions in it, so a group's stats don't drop people who finished it and divide against a shrunken current-only roster", () => {
    const erin = provider({ id: "erin", name: "Erin", role: "massage", sort_order: 1 });
    const jake = provider({ id: "jake", name: "Jake", role: "physio", sort_order: 2, targets: { experience_tier: "new_grad" } }); // moved on from massage
    const roster = rosterForTrainingGroup("massage", [erin, jake], [completion("jake")]);
    expect(roster.map((p) => p.id)).toEqual(["erin", "jake"]);
  });

  it("never includes Michael, current or historical, even with a completion on record for him", () => {
    const michael = provider({ id: "michael", name: "Michael", role: "massage" });
    expect(rosterForTrainingGroup("massage", [michael], [completion("michael")])).toEqual([]);
  });

  it("orders historical-only members after current ones, by sort_order", () => {
    const erin = provider({ id: "erin", name: "Erin", role: "massage", sort_order: 1 });
    const jake = provider({ id: "jake", name: "Jake", role: "ep", sort_order: 5 }); // moved on from massage
    const karly = provider({ id: "karly", name: "Karly", role: "ep", sort_order: 2 }); // moved on from massage
    const roster = rosterForTrainingGroup("massage", [erin, jake, karly], [completion("jake"), completion("karly")]);
    expect(roster.map((p) => p.id)).toEqual(["erin", "karly", "jake"]);
  });
});

describe("fullyCompletedTopicIds — the Training Plan picker's green-dot signal", () => {
  function completion(topicId: string, providerId: string): TrainingCompletion {
    return { id: `${topicId}-${providerId}`, topic_id: topicId, provider_id: providerId, completed_at: "2026-01-01", marked_by: null, note: null };
  }

  it("marks a topic complete only once EVERY roster member has ticked it", () => {
    const erin = provider({ id: "erin", name: "Erin", role: "massage" });
    const jake = provider({ id: "jake", name: "Jake", role: "massage" });
    const t = topic({ id: "t1", training_group: "massage" });
    const partial = fullyCompletedTopicIds([erin, jake], [t], [completion("t1", "erin")]);
    expect(partial.has("t1")).toBe(false);

    const full = fullyCompletedTopicIds([erin, jake], [t], [completion("t1", "erin"), completion("t1", "jake")]);
    expect(full.has("t1")).toBe(true);
  });

  it("a topic with zero completions is never marked complete", () => {
    const erin = provider({ id: "erin", name: "Erin", role: "massage" });
    const t = topic({ id: "t1", training_group: "massage" });
    expect(fullyCompletedTopicIds([erin], [t], []).has("t1")).toBe(false);
  });

  it("an empty roster (no one currently in the group, no history) never marks its topics complete", () => {
    const t = topic({ id: "t1", training_group: "massage" });
    expect(fullyCompletedTopicIds([], [t], []).has("t1")).toBe(false);
  });

  it("only checks who's CURRENTLY in the group, not the wider physio-track roster — a brand-new New Grad who hasn't reached Associate content yet must never block an Associate topic from going green", () => {
    const imogen = provider({ id: "imogen", name: "Imogen", role: "physio", sort_order: 1, targets: { experience_tier: "new_grad" } }); // current New Grad, not yet on Associate content
    const dean = provider({ id: "dean", name: "Dean", role: "physio", sort_order: 2, targets: { experience_tier: "2_5yr" } }); // current Associate
    const t = topic({ id: "as1", training_group: "associate" });
    // Dean (the only person actually doing Associate training right now) has done it —
    // Imogen not having it (she isn't even in Associate yet) must not block the dot.
    const result = fullyCompletedTopicIds([imogen, dean], [t], [completion("as1", "dean")]);
    expect(result.has("as1")).toBe(true);
  });

  it("a current New Grad not completing a New Grad topic correctly withholds the dot, even though they're also (irrelevantly) on Associate's wider roster", () => {
    const imogen = provider({ id: "imogen", name: "Imogen", role: "physio", sort_order: 1, targets: { experience_tier: "new_grad" } });
    const t = topic({ id: "ng1", training_group: "new_grad" });
    expect(fullyCompletedTopicIds([imogen], [t], []).has("ng1")).toBe(false);
  });

  it("never lets Michael's own completion count toward the roster, since he's excluded from every roster", () => {
    const michael = provider({ id: "michael", name: "Michael", role: "massage" });
    const t = topic({ id: "t1", training_group: "massage" });
    // Michael has no roster at all (empty), so there's nothing to be "fully" complete against.
    expect(fullyCompletedTopicIds([michael], [t], [completion("t1", "michael")]).has("t1")).toBe(false);
  });
});
