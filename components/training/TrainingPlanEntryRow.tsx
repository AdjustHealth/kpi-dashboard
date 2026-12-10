"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TrainingTopic } from "@/lib/trainingData";
import { TrainingPlanEntry } from "@/lib/trainingPlan";

/**
 * One planned session — topic (either picked from the group's own
 * curriculum, keeping planning in sync with the completion log, or a
 * custom one-off not in that list yet), trainer, and a free note. Always
 * inline-editable (no separate edit mode) since every field here is a
 * quick pick/short note, not something worth a multi-step form.
 */
export function TrainingPlanEntryRow({
  entry,
  topics,
  providers,
  canEdit,
  completedTopicIds,
}: {
  entry: TrainingPlanEntry;
  topics: TrainingTopic[];
  providers: { id: string; name: string }[];
  canEdit: boolean;
  /** Topic ids this group's whole roster has already ticked off — shown as a green dot in the picker, so scheduling "what's next" doesn't need a trip back to the completion sheet. See lib/trainingData.ts's fullyCompletedTopicIds. */
  completedTopicIds?: Set<string>;
}) {
  const router = useRouter();
  const [topicId, setTopicId] = useState(entry.topic_id ?? "");
  const [topicText, setTopicText] = useState(entry.topic_text ?? "");
  const [customMode, setCustomMode] = useState(entry.topic_id === null && !!entry.topic_text);
  const [trainerProviderId, setTrainerProviderId] = useState(entry.trainer_provider_id ?? "");
  const [notes, setNotes] = useState(entry.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await fetch(`/api/training-plan/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  function selectTopic(value: string) {
    if (value === "__custom__") {
      setCustomMode(true);
      setTopicId("");
      patch({ topicId: null });
      return;
    }
    setCustomMode(false);
    setTopicId(value);
    setTopicText("");
    patch({ topicId: value || null, topicText: null });
  }

  async function deleteEntry() {
    if (!window.confirm("Remove this planned session?")) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/training-plan/${entry.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to delete");
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong");
      setDeleting(false);
    }
  }

  if (!canEdit) {
    const matchedTopic = topicId ? topics.find((t) => t.id === topicId) : undefined;
    const topicName = topicId ? (matchedTopic ? (matchedTopic.category ? `${matchedTopic.category} — ${matchedTopic.name}` : matchedTopic.name) : "—") : topicText || "—";
    const trainerName = providers.find((p) => p.id === trainerProviderId)?.name ?? "Unassigned";
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2 text-sm">
        <span className="font-medium text-foreground">{topicName}</span>
        <span className="text-xs text-muted">{trainerName}</span>
        {notes && <span className="text-xs text-muted">· {notes}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
      <select
        value={customMode ? "__custom__" : topicId}
        onChange={(e) => selectTopic(e.target.value)}
        className="min-w-40 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground"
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
          onBlur={() => patch({ topicText: topicText.trim() || null })}
          placeholder="Topic name"
          className="min-w-36 flex-1 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground placeholder:text-muted"
        />
      )}
      <select
        value={trainerProviderId}
        onChange={(e) => {
          setTrainerProviderId(e.target.value);
          patch({ trainerProviderId: e.target.value || null });
        }}
        className="min-w-32 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground"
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
        onBlur={() => patch({ notes: notes.trim() || null })}
        placeholder="Notes (optional)"
        className="min-w-32 flex-1 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs text-foreground placeholder:text-muted"
      />
      <button
        type="button"
        title="Remove this session"
        onClick={deleteEntry}
        disabled={deleting}
        className="flex h-7 w-7 flex-none items-center justify-center rounded-md text-muted hover:bg-danger/15 hover:text-danger disabled:opacity-50"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18" />
          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        </svg>
      </button>
      {saving && <span className="text-[10px] text-muted">Saving…</span>}
    </div>
  );
}
