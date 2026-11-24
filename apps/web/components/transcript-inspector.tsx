"use client";

import type {
  AudioClipManifest,
  TranscriptSegment,
  TranscriptView,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import {
  AlertTriangle,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Play,
  Search,
  Volume2,
} from "lucide-react";
import { useMemo, useState } from "react";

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
}: TranscriptInspectorProps) {
  const [view, setView] = useState<TranscriptView>("corrected");
  const [search, setSearch] = useState("");
  const [showRevisions, setShowRevisions] = useState(true);
  const [expandedCollapsedIds, setExpandedCollapsedIds] = useState<Set<string>>(new Set());
  const [creatingClipForId, setCreatingClipForId] = useState<string | null>(null);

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
      if (response.ok) {
        const json = (await response.json()) as { data: AudioClipManifest };
        onClipCreated(json.data);
      }
    } finally {
      setCreatingClipForId(null);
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
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter transcript words or speakers…"
              aria-label="Filter transcript"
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

      {clips.length > 0 && (
        <section className="clips-strip" aria-label="Saved source audio moments">
          <span className="clips-strip-title">Saved moments ({clips.length}):</span>
          <div className="clips-strip-items">
            {clips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                className="clip-pill"
                onClick={() => onPlayClip(clip)}
              >
                <Play size={12} />
                <span>{clip.title}</span>
                <code>{formatTimestamp(clip.startMs)}</code>
              </button>
            ))}
          </div>
        </section>
      )}

      {filteredSegments.length === 0 ? (
        <div className="empty-panel-state">
          <p>No transcript segments match your current filter.</p>
        </div>
      ) : (
        <div className="transcript-list">
          {filteredSegments.map((segment) => {
            const isActiveTime =
              currentTimeMs >= segment.startMs && currentTimeMs <= segment.endMs;
            const isSelected = selectedSegmentId === segment.id;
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
                  <ChevronRight size={14} />
                  <code>{formatTimestamp(segment.startMs)}</code>
                  <span>
                    Collapsed {turnKindDisplay(segment.turnKind).toLowerCase()} ({segment.speakerLabel})
                    — click to inspect raw text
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
                onClick={() => onSelectSegment(segment)}
              >
                <div className="transcript-row-meta">
                  <button
                    type="button"
                    className="timestamp-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeekAudioMs(segment.startMs);
                    }}
                    title="Seek audio to this moment"
                  >
                    <Volume2 size={12} />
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
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapsed(segment.id);
                      }}
                    >
                      <ChevronDown size={12} />
                      Collapse
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-ghost btn-xs ml-auto"
                    disabled={creatingClipForId === segment.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleSaveClip(segment);
                    }}
                    title="Bookmark as playable audio clip"
                  >
                    <BookmarkPlus size={13} />
                    <span>{creatingClipForId === segment.id ? "Saving…" : "Clip"}</span>
                  </button>
                </div>

                <p className="transcript-row-text">{displayText}</p>

                {showRevisions && view !== "evidence" && segment.revisions.length > 0 && (
                  <div className="revision-ledger-chips" aria-label="Transcript revisions">
                    {segment.revisions.map((rev) => (
                      <span key={rev.id} className="revision-chip">
                        <small>{rev.reason}:</small> <del>{rev.originalText}</del> →{" "}
                        <ins>{rev.revisedText}</ins>
                      </span>
                    ))}
                  </div>
                )}

                {segment.reconstruction && (
                  <div className="segment-reconstruction-box" role="note">
                    <div className="reconstruction-banner">
                      <AlertTriangle size={14} />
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
