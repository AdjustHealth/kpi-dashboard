"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Select, Input } from "@/components/ui/Field";
import { TrainingTopic } from "@/lib/trainingData";
import { TrainingPlanEntry } from "@/lib/trainingPlan";

const ROW_GRID = "grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,2fr)_150px_minmax(0,1fr)_28px]";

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
  /** Topic ids this group's whole roster has already ticked off — shown as a green dot in the picker. See lib/trainingData.ts's fullyCompletedTopicIds. */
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
  const [error, setError] = useState<string | null>(null);

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/training-plan/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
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
      setError(err instanceof Error ? err.message : "Something went wrong");
      setDeleting(false);
    }
  }

  if (!canEdit) {
    const matchedTopic = topicId ? topics.find((t) => t.id === topicId) : undefined;
    const topicName = topicId ? (matchedTopic ? (matchedTopic.category ? `${matchedTopic.category} — ${matchedTopic.name}` : matchedTopic.name) : "—") : topicText || "—";
    const trainerName = providers.find((p) => p.id === trainerProviderId)?.name ?? "Unassigned";
    return (
      <div className={`${ROW_GRID} rounded-lg border border-border bg-surface px-3 py-2.5 text-sm`}>
        <span className="font-medium text-foreground">{topicName}</span>
        <span className="text-xs text-muted">{trainerName}</span>
        {notes && <span className="text-xs text-muted">{notes}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className={`${ROW_GRID} rounded-lg border border-border bg-surface p-2 transition-opacity ${saving ? "opacity-60" : ""}`}>
        <Select value={customMode ? "__custom__" : topicId} onChange={(e) => selectTopic(e.target.value)} className="text-sm">
          <option value="">— Select topic —</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {completedTopicIds?.has(t.id) ? "🟢 " : ""}
              {t.category ? `${t.category} — ${t.name}` : t.name}
            </option>
          ))}
          <option value="__custom__">Custom topic…</option>
        </Select>
        <Select value={trainerProviderId} onChange={(e) => { setTrainerProviderId(e.target.value); patch({ trainerProviderId: e.target.value || null }); }} className="text-sm">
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
          onBlur={() => patch({ notes: notes.trim() || null })}
          placeholder="Notes (optional)"
          className="text-sm"
        />
        <button
          type="button"
          title="Remove this session"
          onClick={deleteEntry}
          disabled={deleting}
          className="flex h-8 w-8 flex-none items-center justify-center justify-self-end rounded-md text-muted hover:bg-danger/15 hover:text-danger disabled:opacity-50 sm:justify-self-auto"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18" />
            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          </svg>
        </button>
      </div>
      {customMode && (
        <Input
          value={topicText}
          onChange={(e) => setTopicText(e.target.value)}
          onBlur={() => patch({ topicText: topicText.trim() || null })}
          placeholder="Custom topic name"
          className="text-sm"
        />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
