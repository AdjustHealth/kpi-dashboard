"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TrainingTopic } from "@/lib/trainingData";

/**
 * Adds a new planned session to one week's group cell on the Training Plan
 * board. Picking a topic or trainer (or leaving a note) saves it straight
 * away — same as editing an already-existing session — rather than
 * needing an explicit Save click: whichever field is touched first creates
 * the row immediately with that one field set, the form collapses back to
 * the "+ Add session" button, and the new row then shows up as an
 * ordinary editable TrainingPlanEntryRow for whatever's left to fill in.
 */
export function AddTrainingPlanEntryForm({
  weekEnding,
  trainingGroup,
  topics,
  providers,
  completedTopicIds,
}: {
  weekEnding: string;
  trainingGroup: string;
  topics: TrainingTopic[];
  providers: { id: string; name: string }[];
  /** Topic ids this group's whole roster has already ticked off — shown as a green dot in the picker. See lib/trainingData.ts's fullyCompletedTopicIds. */
  completedTopicIds?: Set<string>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [topicId, setTopicId] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const [topicText, setTopicText] = useState("");
  const [trainerProviderId, setTrainerProviderId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  // Guards against a second field's change firing a second create while the
  // first is still in flight (or has just landed) — only the first touched
  // field should ever actually create the row.
  const createdRef = useRef(false);

  async function create(patch: Record<string, unknown>) {
    if (createdRef.current) return;
    createdRef.current = true;
    setSaving(true);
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
      setOpen(false);
      setTopicId("");
      setCustomMode(false);
      setTopicText("");
      setTrainerProviderId("");
      setNotes("");
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong");
      createdRef.current = false;
    } finally {
      setSaving(false);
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

  function selectTrainer(value: string) {
    setTrainerProviderId(value);
    create({ trainerProviderId: value || null });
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
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/50 bg-surface px-3 py-2">
      <select
        value={customMode ? "__custom__" : topicId}
        onChange={(e) => selectTopic(e.target.value)}
        disabled={saving}
        autoFocus
        className="min-w-40 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground disabled:opacity-50"
      >
        <option value="">— Select topic —</option>
        {topics.map((t) => (
          <option key={t.id} value={t.id}>
            {completedTopicIds?.has(t.id) ? "🟢 " : ""}
            {t.category ? `${t.category} — ${t.name}` : t.name}
          </option>
        ))}
        <option value="__custom__">Custom topic…</option>
      </select>
      {customMode && (
        <input
          value={topicText}
          onChange={(e) => setTopicText(e.target.value)}
          onBlur={() => topicText.trim() && create({ topicText: topicText.trim() })}
          placeholder="Topic name"
          disabled={saving}
          className="min-w-36 flex-1 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground placeholder:text-muted disabled:opacity-50"
        />
      )}
      <select
        value={trainerProviderId}
        onChange={(e) => selectTrainer(e.target.value)}
        disabled={saving}
        className="min-w-32 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground disabled:opacity-50"
      >
        <option value="">— Trainer —</option>
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => notes.trim() && create({ notes: notes.trim() })}
        placeholder="Notes (optional)"
        disabled={saving}
        className="min-w-32 flex-1 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground placeholder:text-muted disabled:opacity-50"
      />
      <button type="button" onClick={() => setOpen(false)} disabled={saving} className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted disabled:opacity-50">
        Cancel
      </button>
      {saving && <span className="text-[10px] text-muted">Saving…</span>}
    </div>
  );
}
