"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Select, Input } from "@/components/ui/Field";
import { TrainingTopic } from "@/lib/trainingData";
import { TrainingPlanEntry } from "@/lib/trainingPlan";
import { TrainingPlanEntryRow } from "@/components/training/TrainingPlanEntryRow";

const ROW_GRID = "grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,2fr)_150px_minmax(0,1fr)_28px]";

/**
 * Adds a new planned session to one week's group cell on the Training Plan
 * board. Picking a topic or trainer (or leaving a note) saves it straight
 * away — same as editing an already-existing session — rather than
 * needing an explicit Save click: whichever field is touched first creates
 * the row immediately with that one field set.
 *
 * The newly created row renders itself in place right away (as an ordinary
 * editable TrainingPlanEntryRow) instead of waiting on the page's own
 * data refresh to land — `existingEntryIds` tells this component once the
 * parent's own entries list has caught up, at which point it hands
 * rendering over to the parent's own copy and goes back to being the
 * "+ Add session" button, ready for the next one.
 */
export function AddTrainingPlanEntryForm({
  weekEnding,
  trainingGroup,
  topics,
  providers,
  completedTopicIds,
  existingEntryIds,
}: {
  weekEnding: string;
  trainingGroup: string;
  topics: TrainingTopic[];
  providers: { id: string; name: string }[];
  /** Topic ids this group's whole roster has already ticked off — shown as a green dot in the picker. See lib/trainingData.ts's fullyCompletedTopicIds. */
  completedTopicIds?: Set<string>;
  /** Ids the parent's own entries list already has for this group/week — once a just-created row's id shows up here, this component stops rendering its own local copy of it. */
  existingEntryIds?: Set<string>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [topicId, setTopicId] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const [topicText, setTopicText] = useState("");
  const [trainerProviderId, setTrainerProviderId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdEntry, setCreatedEntry] = useState<TrainingPlanEntry | null>(null);
  // Guards against a second field's change firing a second create while the
  // first is still in flight — only the first touched field should ever
  // actually create the row.
  const creatingRef = useRef(false);

  async function create(patch: Record<string, unknown>) {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/training-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekEnding,
          trainingGroup,
          topicId: topicId || null,
          topicText: topicText.trim() || null,
          trainerProviderId: trainerProviderId || null,
          notes: notes.trim() || null,
          ...patch,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to add session");
      const { data } = await res.json();
      setCreatedEntry(data as TrainingPlanEntry);
      setOpen(false);
      setTopicId("");
      setCustomMode(false);
      setTopicText("");
      setTrainerProviderId("");
      setNotes("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
      creatingRef.current = false;
    }
  }

  function selectTopic(value: string) {
    if (value === "__custom__") {
      setCustomMode(true);
      setTopicId("");
      return;
    }
    setCustomMode(false);
    setTopicId(value);
    setTopicText("");
    create({ topicId: value || null, topicText: null });
  }

  // Once the parent's own entries list has caught up (the just-created
  // row's id shows up in existingEntryIds), stop rendering this local copy
  // and hand off to the parent's own TrainingPlanEntryRow for it — no
  // effect needed, this just falls through to the button below once that
  // becomes true.
  if (createdEntry && !existingEntryIds?.has(createdEntry.id)) {
    return <TrainingPlanEntryRow entry={createdEntry} topics={topics} providers={providers} canEdit completedTopicIds={completedTopicIds} />;
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs font-semibold text-muted hover:border-accent hover:text-accent"
      >
        + Add session
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className={`${ROW_GRID} rounded-lg border border-accent/50 bg-surface p-2 transition-opacity ${saving ? "opacity-60" : ""}`}>
        <Select value={customMode ? "__custom__" : topicId} onChange={(e) => selectTopic(e.target.value)} autoFocus disabled={saving} className="text-sm">
          <option value="">— Select topic —</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {completedTopicIds?.has(t.id) ? "🟢 " : ""}
              {t.category ? `${t.category} — ${t.name}` : t.name}
            </option>
          ))}
          <option value="__custom__">Custom topic…</option>
        </Select>
        <Select
          value={trainerProviderId}
          onChange={(e) => {
            setTrainerProviderId(e.target.value);
            create({ trainerProviderId: e.target.value || null });
          }}
          disabled={saving}
          className="text-sm"
        >
          <option value="">— Trainer —</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes.trim() && create({ notes: notes.trim() })}
          placeholder="Notes (optional)"
          disabled={saving}
          className="text-sm"
        />
        <button
          type="button"
          title="Cancel"
          onClick={() => setOpen(false)}
          disabled={saving}
          className="flex h-8 w-8 flex-none items-center justify-center justify-self-end rounded-md text-muted hover:bg-surface-raised hover:text-foreground disabled:opacity-50 sm:justify-self-auto"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
      {customMode && (
        <Input
          value={topicText}
          onChange={(e) => setTopicText(e.target.value)}
          onBlur={() => topicText.trim() && create({ topicText: topicText.trim() })}
          placeholder="Custom topic name"
          disabled={saving}
          className="text-sm"
        />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
