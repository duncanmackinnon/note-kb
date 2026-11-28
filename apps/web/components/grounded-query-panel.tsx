"use client";

import type {
  AudioClipManifest,
  EvidenceReference,
  QueryMode,
  QueryResponse,
} from "@note-kb/contracts";
import { Info, Play, Search, Send, Volume2, X } from "lucide-react";
import { useId, useState } from "react";

type GroundedQueryPanelProps = {
  workspaceId: string;
  courseId: string;
  lectureId: string | null;
  clips: AudioClipManifest[];
  onCitationClick: (citation: EvidenceReference) => void;
  onPlayClip: (clip: AudioClipManifest) => void;
  onClose?: () => void;
};

const QUERY_MODES: Array<{ value: QueryMode; label: string; hint: string }> = [
  { value: "explain", label: "Explain", hint: "Grounded explanation from notes & speech" },
  { value: "evidence", label: "Verbatim Evidence", hint: "Exact quotes + ASR revision trail" },
  { value: "find_moment", label: "Find Moment", hint: "Locate timestamps in lecture audio" },
  { value: "reconstruction", label: "Obscured Audio", hint: "Inspect semantic reconstructions" },
  { value: "compare", label: "Compare", hint: "Contrast concepts across course" },
  { value: "synthesis", label: "Course Synthesis", hint: "Connect ideas across lectures" },
  { value: "study_coach", label: "Study Coach", hint: "Prioritize based on mastery & prereqs" },
];

export function GroundedQueryPanel({
  workspaceId,
  courseId,
  lectureId,
  clips,
  onCitationClick,
  onPlayClip,
  onClose,
}: GroundedQueryPanelProps) {
  const queryPanelId = useId();
  const queryInputId = `${queryPanelId}-input`;
  const [mode, setMode] = useState<QueryMode>("explain");
  const [scope, setScope] = useState<"lecture" | "course">("lecture");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runQuery(qText: string, overrideMode?: QueryMode) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    const activeMode = overrideMode ?? mode;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          courseId,
          ...(scope === "lecture" && lectureId ? { lectureId } : {}),
          mode: activeMode,
          question: trimmed,
        }),
      });
      const json = (await res.json()) as { data?: QueryResponse; error?: string };
      if (!res.ok || !json.data) {
        setError(json.error ?? "Query failed");
        return;
      }
      setResponse(json.data);
    } catch {
      setError("Network error while querying lecture evidence.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside className="query-drawer" aria-label="Evidence-grounded search and questions">
      <header className="query-drawer-header">
        <div>
          <h2 style={{ fontSize: "15px", margin: 0, fontFamily: "var(--font-serif)" }}>
            Grounded Search & Ask
          </h2>
          <span className="muted-meta">Cited answers only</span>
        </div>
        {onClose && (
          <button
            type="button"
            className="ink-icon-btn"
            onClick={onClose}
            aria-label="Close grounded query panel"
            title="Close panel"
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </header>

      <div className="query-mode-pills" role="tablist" aria-label="Query mode">
        {QUERY_MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="tab"
            aria-selected={mode === m.value}
            className={`mode-pill ${mode === m.value ? "active" : ""}`}
            onClick={() => setMode(m.value)}
            title={m.hint}
          >
            {m.label}
          </button>
        ))}
      </div>

      <form
        className="query-form"
        onSubmit={(e) => {
          e.preventDefault();
          void runQuery(question);
        }}
      >
        <div className="query-scope-row">
          <label className="radio-inline">
            <input
              type="radio"
              name={`${queryPanelId}-scope`}
              checked={scope === "lecture"}
              onChange={() => setScope("lecture")}
            />
            <span>Active lecture</span>
          </label>
          <label className="radio-inline">
            <input
              type="radio"
              name={`${queryPanelId}-scope`}
              checked={scope === "course"}
              onChange={() => setScope("course")}
            />
            <span>All course lectures</span>
          </label>
        </div>

        <label htmlFor={queryInputId} className="muted-meta">
          Question or timestamp
        </label>
        <div className="query-input-box">
          <Search size={14} aria-hidden="true" />
          <input
            id={queryInputId}
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question or search a timestamp (e.g., 1:04, chaining, smoothness)..."
          />
          <button type="submit" className="btn-primary btn-xs" disabled={loading || !question.trim()}>
            <Send size={13} aria-hidden="true" />
            <span>{loading ? "Searching..." : "Ask"}</span>
          </button>
        </div>
      </form>

      <div className="query-quick-starters">
        <button
          type="button"
          className="starter-chip"
          onClick={() => {
            const q = "What should I study next based on my mastery gaps?";
            setMode("study_coach");
            setQuestion(q);
            void runQuery(q, "study_coach");
          }}
        >
          Study plan from mastery
        </button>
        <button
          type="button"
          className="starter-chip"
          onClick={() => {
            const q = "Inspect obscured audio or reconstructions";
            setMode("reconstruction");
            setQuestion(q);
            void runQuery(q, "reconstruction");
          }}
        >
          Check obscured intervals
        </button>
      </div>

      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}

      {response && (
        <div className="query-result-card">
          <div className="query-confidence-row">
            <span className="epistemic-tag tag-grounded">
              Evidence confidence: {Math.round(response.confidence * 100)}%
            </span>
          </div>

          <div className="query-answer-body">
            {response.answer.split("\n\n").map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>

          {response.limitations.length > 0 && (
            <div className="query-limitations">
              <Info size={14} aria-hidden="true" />
              <ul>
                {response.limitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
              </ul>
            </div>
          )}

          {response.citations.length > 0 && (
            <div className="query-citations-section">
              <h3>Supporting citations</h3>
              <div className="block-citations">
                {response.citations.map((cite) => (
                  <button
                    key={cite.id}
                    type="button"
                    className="citation-chip"
                    onClick={() => onCitationClick(cite)}
                  >
                    <Volume2 size={12} aria-hidden="true" />
                    <span>{cite.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {response.clipIds.length > 0 && (
            <div className="query-citations-section">
              <h3>Playable source clips</h3>
              <div className="block-citations">
                {response.clipIds.map((cid) => {
                  const clip = clips.find((c) => c.id === cid);
                  if (!clip) return null;
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      className="clip-pill"
                      onClick={() => onPlayClip(clip)}
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>{clip.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {response.followUps.length > 0 && (
            <div className="query-followups">
              {response.followUps.map((f) => (
                <button
                  key={f}
                  type="button"
                  className="starter-chip"
                  onClick={() => {
                    setQuestion(f);
                    void runQuery(f);
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
