"use client";

import type { AudioClipManifest, TranscriptView } from "@note-kb/contracts";
import {
  BookOpen,
  CirclePlay,
  FileAudio,
  Link2,
  Network,
  PauseCircle,
  PenLine,
  Radio,
  Search,
  WandSparkles,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { InkNotebook } from "@/components/ink-notebook";
import {
  cs230DemoClips,
  cs230DemoCorrections,
  cs230DemoNotes,
  cs230DemoStats,
  cs230DemoStudyCards,
  cs230DemoTranscript,
} from "@/lib/cs230-demo-data";

type DemoPanel = "notebook" | "transcript" | "study";

const transcriptLayerLabels: Record<TranscriptView, string> = {
  evidence: "Raw evidence",
  corrected: "Full transcript",
  focused: "Study view",
};

export function CS230DemoPage() {
  const [activePanel, setActivePanel] = useState<DemoPanel>("notebook");
  const [transcriptView, setTranscriptView] = useState<TranscriptView>("corrected");
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [activeLectureMs, setActiveLectureMs] = useState(0);
  const [selectedSegmentId, setSelectedSegmentId] = useState(cs230DemoTranscript[0]?.id ?? "");
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  const activeClip = useMemo(
    () => cs230DemoClips.find((clip) => clip.id === playingClipId) ?? null,
    [playingClipId],
  );
  const selectedSegment = useMemo(
    () =>
      cs230DemoTranscript.find((segment) => segment.id === selectedSegmentId) ??
      cs230DemoTranscript[0],
    [selectedSegmentId],
  );
  const visibleTranscript = useMemo(
    () =>
      transcriptView === "focused"
        ? cs230DemoTranscript.filter((segment) => !segment.collapsedInFocusedView)
        : cs230DemoTranscript,
    [transcriptView],
  );
  const activeRecording =
    activeClip && playingClipId
      ? {
          id: playingClipId,
          label: activeClip.title,
          elapsedMs: activeLectureMs,
        }
      : undefined;

  function pauseOtherAudio(activeId: string) {
    for (const [id, audio] of Object.entries(audioRefs.current)) {
      if (id !== activeId) audio?.pause();
    }
  }

  function playClip(clip: AudioClipManifest) {
    const audio = audioRefs.current[clip.id];
    if (!audio) return;
    pauseOtherAudio(clip.id);
    audio.currentTime = 0;
    void audio.play();
    setPlayingClipId(clip.id);
    setActiveLectureMs(clip.startMs);
  }

  function openFullTranscript() {
    setActivePanel("transcript");
    setTranscriptView("corrected");
  }

  function textForTranscriptView(segment: (typeof cs230DemoTranscript)[number]) {
    if (transcriptView === "evidence") return segment.evidenceText;
    if (transcriptView === "focused") return segment.focusedText ?? segment.correctedText;
    return segment.correctedText;
  }

  return (
    <main className="cs230-demo-page">
      <section className="cs230-hero" aria-labelledby="cs230-title">
        <div className="cs230-hero-copy">
          <span className="cs230-kicker">Tool walkthrough</span>
          <h1 id="cs230-title">Lecture notes that stay linked to the source audio.</h1>
          <p>
            A Stanford CS230 lecture excerpt is processed into searchable transcript
            evidence, corrected notes, playable source moments, and a handwriting
            surface that links ink strokes back to what was being said.
          </p>
          <div className="cs230-hero-actions">
            <a href="#demo-workspace">Try the notebook</a>
            <a href="#source-audio">Play source clips</a>
            <a href="#demo-workspace" onClick={openFullTranscript}>
              View full transcript
            </a>
          </div>
        </div>

        <aside className="cs230-processing-card" aria-label="Demo processing summary">
          <div className="cs230-processing-ring">
            <span>72</span>
            <small>segments</small>
          </div>
          <div>
            <span className="cs230-kicker">{cs230DemoStats.provider}</span>
            <h2>{cs230DemoStats.topic}</h2>
            <p>
              {formatDuration(cs230DemoStats.durationMs)} source ·{" "}
              {cs230DemoStats.clipCount} source moments ·{" "}
              {cs230DemoCorrections.length} reviewed corrections
            </p>
          </div>
        </aside>
      </section>

      <section className="cs230-proof-grid" aria-label="What this demo shows">
        <ProofCard
          icon={<FileAudio size={18} />}
          label="Source"
          title="Playable lecture evidence"
          detail="Curated source moments let reviewers inspect the audio evidence instantly."
        />
        <ProofCard
          icon={<WandSparkles size={18} />}
          label="Processing"
          title="Corrected transcript"
          detail="The page shows exact ASR text, corrected text, and focused study text."
        />
        <ProofCard
          icon={<PenLine size={18} />}
          label="Notebook"
          title="Ink linked to time"
          detail="Write while audio plays; strokes attach to nearby transcript and audio moments."
        />
        <ProofCard
          icon={<Network size={18} />}
          label="Study"
          title="Concepts become review items"
          detail="Prompt concepts are reorganized into study cards and recall prompts."
        />
      </section>

      <section className="cs230-source-section" id="source-audio">
        <div className="cs230-section-heading">
          <span className="cs230-kicker">Source audio</span>
          <h2>Three real moments from the uploaded CS230 clip</h2>
          <p>
            Press play, then write in the notebook below. The current lecture timestamp
            becomes part of the ink evidence link.
          </p>
        </div>

        <div className="cs230-audio-grid">
          {cs230DemoClips.map((clip, index) => (
            <article
              className={`cs230-audio-card ${playingClipId === clip.id ? "active" : ""}`}
              key={clip.id}
            >
              <div className="cs230-audio-title">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{clip.title}</h3>
                  <p>
                    {formatTimestamp(clip.startMs)} ·{" "}
                    {formatDuration(clip.endMs - clip.startMs)}
                  </p>
                </div>
              </div>
              <p>{clip.transcript}</p>
              <audio
                controls
                preload="metadata"
                ref={(element) => {
                  audioRefs.current[clip.id] = element;
                }}
                src={clip.cloudUrl ?? undefined}
                onEnded={() => {
                  if (playingClipId === clip.id) setPlayingClipId(null);
                }}
                onPause={() => {
                  if (playingClipId === clip.id) setPlayingClipId(null);
                }}
                onPlay={() => {
                  pauseOtherAudio(clip.id);
                  setPlayingClipId(clip.id);
                  setActiveLectureMs(clip.startMs);
                }}
                onTimeUpdate={(event) => {
                  if (playingClipId !== clip.id) return;
                  setActiveLectureMs(
                    clip.startMs + Math.round(event.currentTarget.currentTime * 1000),
                  );
                }}
              />
            </article>
          ))}
        </div>
      </section>

      <section className="cs230-workspace" id="demo-workspace">
        <div className="cs230-workspace-top">
          <div>
            <span className="cs230-kicker">Interactive workspace</span>
            <h2>Listen, write, inspect evidence.</h2>
          </div>
          <div className="cs230-panel-tabs" role="tablist" aria-label="Demo panels">
            {(["notebook", "transcript", "study"] as const).map((panel) => (
              <button
                aria-selected={activePanel === panel}
                className={activePanel === panel ? "active" : ""}
                key={panel}
                role="tab"
                type="button"
                onClick={() => setActivePanel(panel)}
              >
                {panel === "notebook" ? <PenLine size={16} /> : null}
                {panel === "transcript" ? <Search size={16} /> : null}
                {panel === "study" ? <BookOpen size={16} /> : null}
                {panel}
              </button>
            ))}
          </div>
        </div>

        <div className="cs230-workspace-grid">
          <section className="cs230-main-panel">
            {activePanel === "notebook" ? (
              <div className="cs230-notebook-shell">
                <div className="cs230-notebook-guide">
                  <div>
                    <Radio size={17} />
                    <span>{playingClipId ? "Audio-linked writing active" : "Play a clip to link ink to audio"}</span>
                  </div>
                  <strong>{formatTimestamp(activeLectureMs)}</strong>
                </div>
                <div className="cs230-writing-prompts" aria-label="Suggested notes to write">
                  <button type="button">Define jagged frontier</button>
                  <button type="button">List prompt ingredients</button>
                  <button type="button">Sketch chain workflow</button>
                </div>
                <InkNotebook
                  className="cs230-ink-notebook"
                  storageKey="demo:cs230:prompt-engineering:ink"
                  title="Lecture handwriting"
                  description="Use a stylus, finger, or mouse. The page is local-first; linked rows below the canvas show what audio/transcript moment your ink is attached to."
                  linkContext={{
                    ...(activeRecording ? { activeRecording } : {}),
                    lectureDurationMs: cs230DemoStats.durationMs,
                    notes: cs230DemoNotes,
                    transcript: cs230DemoTranscript,
                    clips: cs230DemoClips,
                    onOpenTranscriptSegment: (segmentId) => {
                      setSelectedSegmentId(segmentId);
                      setActivePanel("transcript");
                      setTranscriptView("corrected");
                    },
                    onPlayClip: playClip,
                  }}
                />
              </div>
            ) : null}

            {activePanel === "transcript" ? (
              <div className="cs230-transcript-panel">
                <div className="cs230-transcript-controls">
                  <div>
                    <span className="cs230-kicker">Transcript layers</span>
                    <h3>Processed lecture text</h3>
                    <p className="cs230-transcript-hint">
                      Full transcript shows every available segment in this demo. Study view
                      collapses side discussion and keeps the lecture thread.
                    </p>
                  </div>
                  <div className="cs230-segmented" role="tablist" aria-label="Transcript layer">
                    {(["evidence", "corrected", "focused"] as const).map((view) => (
                      <button
                        aria-selected={transcriptView === view}
                        className={transcriptView === view ? "active" : ""}
                        key={view}
                        role="tab"
                        type="button"
                        onClick={() => setTranscriptView(view)}
                      >
                        {transcriptLayerLabels[view]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="cs230-transcript-list">
                  {visibleTranscript.map((segment) => (
                    <article
                      className={selectedSegmentId === segment.id ? "active" : ""}
                      key={segment.id}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSegmentId(segment.id)}
                      >
                        <span>{formatTimestamp(segment.startMs)}</span>
                        <strong>{segment.speakerLabel}</strong>
                      </button>
                      <p>{textForTranscriptView(segment)}</p>
                      {segment.revisions.length ? (
                        <div className="cs230-revision-row">
                          {segment.revisions.map((item) => (
                            <span key={item.id}>
                              <del>{item.originalText}</del>
                              <ins>{item.revisedText}</ins>
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            {activePanel === "study" ? (
              <div className="cs230-study-panel">
                {cs230DemoStudyCards.map((card) => (
                  <article key={card.title}>
                    <span>{card.label}</span>
                    <h3>{card.title}</h3>
                    <p>{card.detail}</p>
                  </article>
                ))}
              </div>
            ) : null}
          </section>

          <aside className="cs230-side-panel">
            <section className="cs230-now-card">
              <div>
                {playingClipId ? <PauseCircle size={18} /> : <CirclePlay size={18} />}
                <span>{playingClipId ? "Playing source" : "No clip playing"}</span>
              </div>
              <strong>{activeClip?.title ?? "Choose a source clip"}</strong>
              <p>
                {playingClipId
                  ? `Ink strokes are linking around ${formatTimestamp(activeLectureMs)}.`
                  : "Play a clip, then write a few words in the notebook."}
              </p>
            </section>

            <section className="cs230-corrections-card">
              <div className="cs230-card-title">
                <WandSparkles size={17} />
                <div>
                  <strong>Visible corrections</strong>
                  <span>{cs230DemoCorrections.length} examples</span>
                </div>
              </div>
              <div className="cs230-correction-list">
                {cs230DemoCorrections.slice(0, 5).map((item) => (
                  <div key={item.id}>
                    <span>{formatTimestamp(item.at)}</span>
                    <p>
                      <del>{item.before}</del>
                      <ins>{item.after}</ins>
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="cs230-selected-evidence">
              <div className="cs230-card-title">
                <Link2 size={17} />
                <div>
                  <strong>Selected evidence</strong>
                  <span>{selectedSegment ? formatTimestamp(selectedSegment.startMs) : "None"}</span>
                </div>
              </div>
              {selectedSegment ? (
                <p>{selectedSegment.focusedText ?? selectedSegment.correctedText}</p>
              ) : null}
            </section>
          </aside>
        </div>
      </section>
    </main>
  );
}

function ProofCard({
  icon,
  label,
  title,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  title: string;
  detail: string;
}) {
  return (
    <article className="cs230-proof-card">
      <div>
        {icon}
        <span>{label}</span>
      </div>
      <h2>{title}</h2>
      <p>{detail}</p>
    </article>
  );
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatTimestamp(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
