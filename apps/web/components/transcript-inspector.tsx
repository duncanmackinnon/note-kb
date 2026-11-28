"use client";

import type {
  AudioClipManifest,
  TranscriptSegment,
  TranscriptView,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import {
  ArrowRight,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Info,
  Pencil,
  Play,
  Search,
  Trash2,
  Volume2,
} from "lucide-react";
import { useId, useMemo, useState } from "react";

import { speakerRoleDisplay, turnKindDisplay } from "@/lib/speaker-display";

type TranscriptInspectorProps = {
  lectureId: string;
  segments: TranscriptSegment[];
  clips: AudioClipManifest[];
  currentTimeMs: number;
  selectedSegmentId?: string | null;
  onSelectSegment: (segment: TranscriptSegment) => void;
  onSeekAudioMs: (timestampMs: number) => void;
  onPlayClip: (clip: AudioClipManifest) => void;
  onClipCreated: (clip: AudioClipManifest) => void;
  onClipDeleted?: (clipId: string) => void;
  onSegmentUpdated?: (segment: TranscriptSegment) => void;
};

const LAYER_LABELS: Record<TranscriptView, { title: string; subtitle: string }> = {
  evidence: {
    title: "Raw Evidence",
    subtitle: "Immutable verbatim ASR output",
  },
  corrected: {
    title: "Corrected",
    subtitle: "Ledgered terminology & punctuation fixes",
  },
  focused: {
    title: "Professor-Focused",
    subtitle: "Instructional thread; side talk collapsed",
  },
};

export function TranscriptInspector({
  lectureId,
  segments,
  clips,
  currentTimeMs,
  selectedSegmentId,
  onSelectSegment,
  onSeekAudioMs,
  onPlayClip,
  onClipCreated,
  onClipDeleted,
  onSegmentUpdated,
}: TranscriptInspectorProps) {
  const inspectorId = useId();
  const searchInputId = `${inspectorId}-filter`;
  const [view, setView] = useState<TranscriptView>("corrected");
  const [search, setSearch] = useState("");
  const [showRevisions, setShowRevisions] = useState(true);
  const [expandedCollapsedIds, setExpandedCollapsedIds] = useState<Set<string>>(new Set());
  const [creatingClipForId, setCreatingClipForId] = useState<string | null>(null);
  const [deletingClipId, setDeletingClipId] = useState<string | null>(null);

  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editSpeakerDraft, setEditSpeakerDraft] = useState("");
  const [editTextDraft, setEditTextDraft] = useState("");
  const [savingSegment, setSavingSegment] = useState(false);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  const filteredSegments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter((seg) =>
      `${seg.speakerLabel} ${seg.evidenceText} ${seg.correctedText} ${seg.focusedText ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [segments, search]);

  const revisionCount = useMemo(
    () => segments.reduce((sum, s) => sum + s.revisions.length, 0),
    [segments],
  );
  const reconstructionCount = useMemo(
    () => segments.filter((s) => s.reconstruction !== null).length,
    [segments],
  );

  async function handleSaveClip(segment: TranscriptSegment) {
    setCreatingClipForId(segment.id);
    setInspectorError(null);
    try {
      const response = await fetch(`/api/v1/lectures/${lectureId}/clips`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: (segment.focusedText ?? segment.correctedText).slice(0, 68),
          startMs: segment.startMs,
          endMs: segment.endMs,
          transcript: segment.correctedText,
          speakerId: segment.speakerId,
        }),
      });
      const json = (await response.json()) as { data?: AudioClipManifest; error?: string };
      if (!response.ok || !json.data) {
        setInspectorError(json.error ?? "Unable to bookmark audio clip.");
        return;
      }
      onClipCreated(json.data);
    } finally {
      setCreatingClipForId(null);
    }
  }

  async function handleDeleteClip(clipId: string) {
    setDeletingClipId(clipId);
    setInspectorError(null);
    try {
      const response = await fetch(
        `/api/v1/lectures/${lectureId}/clips?clipId=${encodeURIComponent(clipId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const json = (await response.json()) as { error?: string };
        setInspectorError(json.error ?? "Unable to delete saved clip.");
        return;
      }
      onClipDeleted?.(clipId);
    } finally {
      setDeletingClipId(null);
    }
  }

  function startEditingSegment(segment: TranscriptSegment) {
    onSelectSegment(segment);
    setEditingSegmentId(segment.id);
    setEditSpeakerDraft(segment.speakerLabel);
    setEditTextDraft(segment.correctedText);
    setInspectorError(null);
  }

  async function handleSaveSegmentEdit(e: React.FormEvent, segment: TranscriptSegment) {
    e.preventDefault();
    const trimmedText = editTextDraft.trim();
    const trimmedSpeaker = editSpeakerDraft.trim();
    if (!trimmedText || !trimmedSpeaker) {
      setInspectorError("Both speaker label and corrected text are required.");
      return;
    }

    setSavingSegment(true);
    setInspectorError(null);
    try {
      const response = await fetch(`/api/v1/lectures/${lectureId}/transcript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segmentId: segment.id,
          speakerLabel: trimmedSpeaker,
          correctedText: trimmedText,
        }),
      });
      const json = (await response.json()) as { data?: TranscriptSegment; error?: string };
      if (!response.ok || !json.data) {
        setInspectorError(json.error ?? "Unable to save transcript correction.");
        return;
      }
      onSegmentUpdated?.(json.data);
      setEditingSegmentId(null);
    } finally {
      setSavingSegment(false);
    }
  }

  function toggleCollapsed(id: string) {
    setExpandedCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="transcript-inspector">
      <header className="transcript-header">
        <div className="layer-switcher" role="tablist" aria-label="Transcript epistemic layer">
          {(["evidence", "corrected", "focused"] as const).map((layer) => (
            <button
              key={layer}
              type="button"
              role="tab"
              aria-selected={view === layer}
              className={`layer-tab ${view === layer ? "active" : ""}`}
              onClick={() => setView(layer)}
            >
              <strong>{LAYER_LABELS[layer].title}</strong>
              <small>{LAYER_LABELS[layer].subtitle}</small>
            </button>
          ))}
        </div>

        <div className="transcript-filter-bar">
          <label htmlFor={searchInputId} className="muted-meta">
            Filter
          </label>
          <div className="search-input-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              id={searchInputId}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter transcript words or speakers..."
            />
          </div>

          {revisionCount > 0 && view !== "evidence" && (
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={showRevisions}
                onChange={(e) => setShowRevisions(e.target.checked)}
              />
              <span>Show {revisionCount} ledgered edits</span>
            </label>
          )}

          {reconstructionCount > 0 && (
            <span className="epistemic-tag tag-reconstruction">
              {reconstructionCount} obscured interval(s) flagged
            </span>
          )}
        </div>
      </header>

      {inspectorError && (
        <div className="error-banner" role="alert">
          {inspectorError}
        </div>
      )}

      {clips.length > 0 && (
        <section className="clips-strip" aria-label="Saved source audio moments">
          <span className="clips-strip-title">Saved moments ({clips.length}):</span>
          <div className="clips-strip-items">
            {clips.map((clip) => (
              <div key={clip.id} className="clip-pill-wrap">
                <button
                  type="button"
                  className="clip-pill"
                  onClick={() => onPlayClip(clip)}
                >
                  <Play size={12} aria-hidden="true" />
                  <span>{clip.title}</span>
                  <code>{formatTimestamp(clip.startMs)}</code>
                </button>
                <button
                  type="button"
                  className="icon-btn-subtle"
                  aria-label={`Delete clip ${clip.title}`}
                  disabled={deletingClipId === clip.id}
                  onClick={() => void handleDeleteClip(clip.id)}
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {filteredSegments.length === 0 ? (
        <div className="empty-panel-state">
          <p>
            {segments.length === 0
              ? "No transcript turns yet. Add or record a lecture transcript in the source drawer, then process."
              : "No transcript segments match your current filter."}
          </p>
        </div>
      ) : (
        <div className="transcript-list">
          {filteredSegments.map((segment) => {
            const isActiveTime =
              currentTimeMs >= segment.startMs && currentTimeMs <= segment.endMs;
            const isSelected = selectedSegmentId === segment.id;
            const isEditing = editingSegmentId === segment.id;
            const isCollapsed =
              view === "focused" &&
              segment.collapsedInFocusedView &&
              !expandedCollapsedIds.has(segment.id);

            if (isCollapsed) {
              return (
                <button
                  key={segment.id}
                  type="button"
                  className="collapsed-turn-row"
                  onClick={() => toggleCollapsed(segment.id)}
                >
                  <ChevronRight size={14} aria-hidden="true" />
                  <code>{formatTimestamp(segment.startMs)}</code>
                  <span>
                    Collapsed {turnKindDisplay(segment.turnKind).toLowerCase()} ({segment.speakerLabel}):
                    activate to inspect raw text
                  </span>
                </button>
              );
            }

            const displayText =
              view === "evidence"
                ? segment.evidenceText
                : view === "focused"
                  ? (segment.focusedText ?? segment.correctedText)
                  : segment.correctedText;

            return (
              <article
                key={segment.id}
                id={`segment-${segment.id}`}
                className={`transcript-row ${isActiveTime ? "playing" : ""} ${isSelected ? "selected" : ""} ${segment.reconstruction ? "has-reconstruction" : ""}`}
              >
                <div className="transcript-row-meta">
                  <button
                    type="button"
                    className="timestamp-btn"
                    onClick={() => {
                      onSelectSegment(segment);
                      onSeekAudioMs(segment.startMs);
                    }}
                    title="Seek audio to this moment"
                  >
                    <Volume2 size={12} aria-hidden="true" />
                    <span>{formatTimestamp(segment.startMs)}</span>
                  </button>

                  <span className={`speaker-badge role-${segment.speakerRole}`}>
                    {segment.speakerLabel} ·{" "}
                    {speakerRoleDisplay(segment.speakerRole, segment.confidence)}
                  </span>

                  <span className="turn-kind-label">{turnKindDisplay(segment.turnKind)}</span>

                  <span className="asr-conf" title="ASR acoustic confidence">
                    {Math.round(segment.confidence * 100)}% ASR
                  </span>

                  {view === "focused" && segment.collapsedInFocusedView && (
                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      onClick={() => toggleCollapsed(segment.id)}
                    >
                      <ChevronDown size={12} aria-hidden="true" />
                      <span>Collapse</span>
                    </button>
                  )}

                  <div className="composer-btns ml-auto">
                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      onClick={() => {
                        if (isEditing) {
                          setEditingSegmentId(null);
                        } else {
                          startEditingSegment(segment);
                        }
                      }}
                    >
                      <Pencil size={12} aria-hidden="true" />
                      <span>{isEditing ? "Cancel" : "Edit turn"}</span>
                    </button>

                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      disabled={creatingClipForId === segment.id}
                      onClick={() => void handleSaveClip(segment)}
                      title="Bookmark as playable audio clip"
                    >
                      <BookmarkPlus size={13} aria-hidden="true" />
                      <span>{creatingClipForId === segment.id ? "Saving..." : "Clip"}</span>
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <form
                    className="transcript-edit-form"
                    onSubmit={(e) => void handleSaveSegmentEdit(e, segment)}
                  >
                    <label
                      className="field-label"
                      htmlFor={`${inspectorId}-speaker-${segment.id}`}
                    >
                      <span>Speaker</span>
                      <input
                        id={`${inspectorId}-speaker-${segment.id}`}
                        type="text"
                        value={editSpeakerDraft}
                        onChange={(e) => setEditSpeakerDraft(e.target.value)}
                        required
                      />
                    </label>

                    <label
                      className="field-label"
                      htmlFor={`${inspectorId}-text-${segment.id}`}
                    >
                      <span>Corrected text (raw evidence stays immutable)</span>
                      <textarea
                        id={`${inspectorId}-text-${segment.id}`}
                        rows={2}
                        value={editTextDraft}
                        onChange={(e) => setEditTextDraft(e.target.value)}
                        required
                      />
                    </label>

                    <div className="composer-btns">
                      <button
                        type="button"
                        className="btn-ghost btn-xs"
                        onClick={() => setEditingSegmentId(null)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="btn-primary btn-xs" disabled={savingSegment}>
                        {savingSegment ? "Saving..." : "Save correction"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="transcript-row-text">{displayText}</p>
                )}

                {showRevisions && view !== "evidence" && segment.revisions.length > 0 && (
                  <div className="revision-ledger-chips" aria-label="Transcript revisions">
                    {segment.revisions.map((rev) => (
                      <span key={rev.id} className="revision-chip">
                        <small>{rev.reason}:</small> <del>{rev.originalText}</del>{" "}
                        <ArrowRight size={11} aria-hidden="true" />{" "}
                        <ins>{rev.revisedText}</ins>
                      </span>
                    ))}
                  </div>
                )}

                {segment.reconstruction && (
                  <div className="segment-reconstruction-box" role="note">
                    <div className="reconstruction-banner">
                      <Info size={14} aria-hidden="true" />
                      <span>
                        {segment.reconstruction.kind} ·{" "}
                        {Math.round(segment.reconstruction.confidence * 100)}% confidence ·{" "}
                        {segment.reconstruction.interpretationLevel} level (not verbatim speech)
                      </span>
                    </div>
                    {segment.reconstruction.bestInterpretation && (
                      <p className="recon-body">{segment.reconstruction.bestInterpretation}</p>
                    )}
                    {segment.reconstruction.alternatives.length > 0 && (
                      <div className="recon-alternatives">
                        <strong>Alternatives weighed:</strong>
                        <ul>
                          {segment.reconstruction.alternatives.map((alt) => (
                            <li key={alt}>{alt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
