"use client";

import type {
  AudioClipManifest,
  NoteBlock,
  NoteTheme,
  QueryMode,
  QueryResponse,
  TranscriptView,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import {
  BookOpen,
  Brain,
  Check,
  ChevronRight,
  CirclePlay,
  Clock3,
  CloudUpload,
  Download,
  FileAudio,
  FileText,
  GraduationCap,
  HardDriveDownload,
  Library,
  Link2,
  Network,
  NotebookTabs,
  Search,
  Sparkles,
  TriangleAlert,
  Waves,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoWorkspace } from "@/lib/demo-data";
import {
  listLocalClipIds,
  localizeClipAsset,
  resolveClipUrl,
} from "@/lib/local-media";
import { HandwrittenText } from "@/components/handwritten-text";
import { InkNotebook } from "@/components/ink-notebook";
import { MathExpression } from "@/components/math-expression";
import {
  machineLabelDisplay,
  speakerConfidenceDisplay,
  speakerRoleDisplay,
  turnKindDisplay,
} from "@/lib/speaker-display";

type MainView = "notes" | "ink" | "transcript" | "graph" | "study";

const queryModes: { value: QueryMode; label: string }[] = [
  { value: "evidence", label: "Evidence" },
  { value: "explain", label: "Explain" },
  { value: "compare", label: "Compare" },
  { value: "reconstruction", label: "Reconstruction" },
  { value: "synthesis", label: "Course synthesis" },
  { value: "study_coach", label: "Study coach" },
  { value: "find_moment", label: "Find a moment" },
];

export function LectureWorkspace({ data }: { data: DemoWorkspace }) {
  const [mainView, setMainView] = useState<MainView>("notes");
  const [transcriptView, setTranscriptView] = useState<TranscriptView>("focused");
  const [theme, setTheme] = useState<NoteTheme>("handwritten");
  const [queryMode, setQueryMode] = useState<QueryMode>("explain");
  const [question, setQuestion] = useState(
    "Why can a larger learning rate make gradient descent unstable?",
  );
  const [answer, setAnswer] = useState<QueryResponse | null>(null);
  const [querying, setQuerying] = useState(false);
  const [localClipIds, setLocalClipIds] = useState<string[]>([]);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [playbackMessage, setPlaybackMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listLocalClipIds().then(setLocalClipIds);
  }, []);

  const transcript = useMemo(
    () =>
      data.transcript.filter(
        (segment) => transcriptView !== "focused" || !segment.collapsedInFocusedView,
      ),
    [data.transcript, transcriptView],
  );

  async function askCourse() {
    setQuerying(true);
    try {
      const response = await fetch("/api/v1/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: data.workspace.id,
          courseId: data.course.id,
          lectureId: data.lecture.id,
          mode: queryMode,
          question,
        }),
      });
      const payload = (await response.json()) as { data?: QueryResponse; error?: string };
      if (!response.ok || !payload.data) throw new Error(payload.error ?? "Query failed");
      setAnswer(payload.data);
    } finally {
      setQuerying(false);
    }
  }

  async function localizeClip(clip: AudioClipManifest) {
    const storedMedia = await localizeClipAsset(clip);
    setLocalClipIds((current) => [...new Set([...current, clip.id])]);
    setPlaybackMessage(
      storedMedia
        ? `"${clip.title}" is available offline.`
        : "Clip metadata was saved. Audio will localize after processing produces a signed clip URL.",
    );
  }

  async function playClip(clip: AudioClipManifest) {
    const url = await resolveClipUrl(clip);
    if (!url) {
      setPlaybackMessage(
        `The ${formatTimestamp(clip.startMs)} source moment is linked, but this demo has no audio asset.`,
      );
      return;
    }
    const audio = new Audio(url);
    audio.addEventListener("ended", () => {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    });
    await audio.play();
    setPlaybackMessage(`Playing "${clip.title}".`);
  }

  function openNoteBlock(blockId: string) {
    setMainView("notes");
    focusLinkedElement(`note-block-${blockId}`);
  }

  function openTranscriptSegment(segmentId: string) {
    setMainView("transcript");
    setTranscriptView("evidence");
    focusLinkedElement(`transcript-segment-${segmentId}`);
  }

  async function prepareUpload(file: File) {
    setUploadMessage("Validating upload contract…");
    const response = await fetch(`/api/v1/lectures/${data.lecture.id}/uploads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: data.workspace.id,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        byteSize: file.size,
      }),
    });
    const payload = (await response.json()) as {
      data?: { message?: string; objectPath?: string };
      error?: string;
    };
    setUploadMessage(
      payload.data?.message
        ? `${payload.data.message} Object: ${payload.data.objectPath}`
        : payload.error ?? "Upload could not be prepared.",
    );
  }

  return (
    <div className={`app-shell note-theme-${theme}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Waves size={20} strokeWidth={2.4} />
          </div>
          <div>
            <strong>Note Tool</strong>
            <span>Lecture intelligence</span>
          </div>
        </div>

        <nav className="primary-nav" aria-label="Primary navigation">
          <NavItem icon={<Library size={18} />} label="Courses" active />
          <NavItem icon={<NotebookTabs size={18} />} label="All notes" />
          <NavItem icon={<Brain size={18} />} label="Study queue" badge="7" />
          <NavItem icon={<Search size={18} />} label="Search evidence" />
        </nav>

        <div className="sidebar-section">
          <div className="section-label">Current course</div>
          <button className="course-card" type="button">
            <div className="course-icon">
              <GraduationCap size={18} />
            </div>
            <div>
              <strong>{data.course.code}</strong>
              <span>{data.course.title}</span>
            </div>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="sidebar-section lecture-list">
          <div className="section-label row-between">
            <span>Lectures</span>
            <span className="muted-label">8 total</span>
          </div>
          <button className="lecture-list-item active" type="button">
            <span className="lecture-index">08</span>
            <span>
              <strong>Gradient descent</strong>
              <small>Jun 17 · 86 min</small>
            </span>
          </button>
          <button className="lecture-list-item" type="button">
            <span className="lecture-index">07</span>
            <span>
              <strong>Loss functions</strong>
              <small>Jun 15 · 79 min</small>
            </span>
          </button>
          <button className="lecture-list-item" type="button">
            <span className="lecture-index">06</span>
            <span>
              <strong>Linear models</strong>
              <small>Jun 12 · 82 min</small>
            </span>
          </button>
        </div>

        <div className="upload-card">
          <input
            ref={fileInputRef}
            className="sr-only"
            type="file"
            accept="audio/*,video/*,.pdf,.pptx,.docx,.xlsx"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void prepareUpload(file);
            }}
          />
          <CloudUpload size={22} />
          <strong>Add lecture sources</strong>
          <span>Audio, video, slides, notes or datasets</span>
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Choose files
          </button>
          {uploadMessage ? <small className="upload-message">{uploadMessage}</small> : null}
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>{data.course.code}</span>
            <ChevronRight size={14} />
            <span>Lecture 08</span>
          </div>
          <div className="topbar-actions">
            <button className="ghost-button" type="button">
              <Download size={16} /> Export
            </button>
            <button className="avatar" type="button" aria-label="Account">
              DM
            </button>
          </div>
        </header>

        <section className="lecture-hero">
          <div>
            <div className="eyebrow">Lecture 08 · June 17, 2026</div>
            <h1>{data.lecture.title}</h1>
            <div className="hero-meta">
              <span>
                <Clock3 size={15} /> 1h 26m
              </span>
              <span>
                <Check size={15} /> Processing complete
              </span>
              <span>
                <GraduationCap size={15} /> {data.lecture.professorLabel} ·{" "}
                {Math.round((data.lecture.professorConfidence ?? 0) * 100)}%
              </span>
            </div>
          </div>
          <div className="processing-score">
            <div className="score-ring">96</div>
            <div>
              <strong>Evidence quality</strong>
              <span>1 reconstruction flagged</span>
            </div>
          </div>
        </section>

        <div className="view-tabs" role="tablist" aria-label="Lecture views">
          <ViewTab
            icon={<BookOpen size={17} />}
            label="Notes"
            active={mainView === "notes"}
            onClick={() => setMainView("notes")}
          />
          <ViewTab
            icon={<NotebookTabs size={17} />}
            label="Ink notebook"
            active={mainView === "ink"}
            onClick={() => setMainView("ink")}
          />
          <ViewTab
            icon={<FileText size={17} />}
            label="Transcript"
            active={mainView === "transcript"}
            onClick={() => setMainView("transcript")}
          />
          <ViewTab
            icon={<Network size={17} />}
            label="Concept graph"
            active={mainView === "graph"}
            onClick={() => setMainView("graph")}
          />
          <ViewTab
            icon={<Brain size={17} />}
            label="Study"
            active={mainView === "study"}
            onClick={() => setMainView("study")}
          />
        </div>

        <div className="content-grid">
          <section className="primary-panel">
            {mainView === "notes" ? (
              <NotesView
                data={data}
                theme={theme}
                setTheme={setTheme}
                localClipIds={localClipIds}
                localizeClip={localizeClip}
                playClip={playClip}
              />
            ) : null}
            {mainView === "ink" ? (
              <InkNotebook
                storageKey={`demo:${data.workspace.id}:${data.lecture.id}:ink`}
                title="Write beside the generated notes"
                description="Use a stylus or finger for traditional note taking while the app keeps the evidence-backed lecture package next to it."
                linkContext={{
                  lectureDurationMs: data.lecture.durationMs,
                  notes: data.notes,
                  transcript: data.transcript,
                  clips: data.clips,
                  onOpenNoteBlock: openNoteBlock,
                  onOpenTranscriptSegment: openTranscriptSegment,
                  onPlayClip: playClip,
                }}
              />
            ) : null}
            {mainView === "transcript" ? (
              <TranscriptViewPanel
                segments={transcript}
                view={transcriptView}
                setView={setTranscriptView}
              />
            ) : null}
            {mainView === "graph" ? <ConceptGraph data={data} /> : null}
            {mainView === "study" ? <StudyView data={data} /> : null}
          </section>

          <aside className="context-panel">
            <div className="ask-card">
              <div className="card-title-row">
                <div className="icon-chip violet">
                  <Sparkles size={17} />
                </div>
                <div>
                  <strong>Ask this course</strong>
                  <span>Answers stay linked to evidence</span>
                </div>
              </div>
              <label>
                <span className="sr-only">Query mode</span>
                <select
                  value={queryMode}
                  onChange={(event) => setQueryMode(event.target.value as QueryMode)}
                >
                  {queryModes.map((mode) => (
                    <option key={mode.value} value={mode.value}>
                      {mode.label}
                    </option>
                  ))}
                </select>
              </label>
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                rows={4}
              />
              <button
                className="primary-button"
                type="button"
                onClick={() => void askCourse()}
                disabled={querying || !question.trim()}
              >
                {querying ? "Searching evidence…" : "Ask with evidence"}
              </button>
              {answer ? <QueryAnswer answer={answer} /> : null}
            </div>

            <div className="context-card">
              <div className="card-heading">
                <strong>Important moments</strong>
                <span>{data.clips.length} saved moments</span>
              </div>
              <div className="clip-list">
                {data.clips.map((clip) => (
                  <ClipRow
                    key={clip.id}
                    clip={clip}
                    localized={localClipIds.includes(clip.id)}
                    onLocalize={() => void localizeClip(clip)}
                    onPlay={() => void playClip(clip)}
                  />
                ))}
              </div>
              {playbackMessage ? <small className="playback-message">{playbackMessage}</small> : null}
            </div>

            <div className="context-card source-card">
              <div className="card-heading">
                <strong>Source coverage</strong>
                <span>Evidence used in this package</span>
              </div>
              <SourceRow icon={<FileAudio size={16} />} label="Lecture audio" detail="86 min" />
              <SourceRow icon={<FileText size={16} />} label="Slide deck" detail="24 slides" />
              <SourceRow icon={<NotebookTabs size={16} />} label="Prior lectures" detail="7 indexed" />
              <SourceRow icon={<Link2 size={16} />} label="Course glossary" detail="48 terms" />
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

function NotesView({
  data,
  theme,
  setTheme,
  localClipIds,
  localizeClip,
  playClip,
}: {
  data: DemoWorkspace;
  theme: NoteTheme;
  setTheme: (theme: NoteTheme) => void;
  localClipIds: string[];
  localizeClip: (clip: AudioClipManifest) => Promise<void>;
  playClip: (clip: AudioClipManifest) => Promise<void>;
}) {
  const handwritten = theme === "handwritten";

  return (
    <>
      <div className="panel-toolbar">
        <div>
          <span className="toolbar-label">Presentation</span>
          <select value={theme} onChange={(event) => setTheme(event.target.value as NoteTheme)}>
            <option value="academic">Clean academic</option>
            <option value="revision">Dense revision guide</option>
            <option value="handwritten">Handwritten notebook</option>
            <option value="presentation">Presentation notes</option>
            <option value="accessible">High contrast</option>
          </select>
        </div>
        <span className="version-pill">v{data.notes.version} · evidence-backed</span>
      </div>

      <article className="note-document">
        <header className="note-header">
          <span className="note-kicker">Machine Learning Foundations · Lecture 08</span>
          <h2>
            <HandwrittenText text={data.notes.title} enabled={handwritten} />
          </h2>
          <p>
            <HandwrittenText text={data.notes.overview} enabled={handwritten} />
          </p>
          <div className="learning-objectives">
            <strong>After this lecture, you should be able to</strong>
            <ul>
              {data.notes.learningObjectives.map((objective) => (
                <li key={objective}>
                  <Check size={15} /> <HandwrittenText text={objective} enabled={handwritten} />
                </li>
              ))}
            </ul>
          </div>
        </header>

        <div className="note-blocks">
          {data.notes.blocks.map((block) => (
            <NoteBlockView
              key={block.id}
              block={block}
              clips={data.clips}
              localClipIds={localClipIds}
              localizeClip={localizeClip}
              playClip={playClip}
              handwritten={handwritten}
            />
          ))}
        </div>

        <section className="summary-section">
          <h3>Lecture summary</h3>
          <ol>
            {data.notes.summary.map((item) => (
              <li key={item}>
                <HandwrittenText text={item} enabled={handwritten} />
              </li>
            ))}
          </ol>
        </section>
      </article>
    </>
  );
}

function NoteBlockView({
  block,
  clips,
  localClipIds,
  localizeClip,
  playClip,
  handwritten,
}: {
  block: NoteBlock;
  clips: AudioClipManifest[];
  localClipIds: string[];
  localizeClip: (clip: AudioClipManifest) => Promise<void>;
  playClip: (clip: AudioClipManifest) => Promise<void>;
  handwritten: boolean;
}) {
  const citationFooter = block.citations.length ? (
    <div className="citation-row">
      {block.citations.map((citation) => (
        <button type="button" key={citation.id}>
          <Link2 size={12} />
          {citation.label}
        </button>
      ))}
    </div>
  ) : null;
  const anchorProps = {
    id: `note-block-${block.id}`,
    "data-note-block-id": block.id,
  };

  switch (block.type) {
    case "heading":
      return (
        <section {...anchorProps} className="note-section-heading">
          <h3>
            <HandwrittenText text={block.text} enabled={handwritten} />
          </h3>
        </section>
      );
    case "explanation":
      return (
        <section {...anchorProps} className="note-prose">
          {block.title ? (
            <h4>
              <HandwrittenText text={block.title} enabled={handwritten} />
            </h4>
          ) : null}
          <p>
            <HandwrittenText text={block.text} enabled={handwritten} />
          </p>
          {citationFooter}
        </section>
      );
    case "definition":
      return (
        <section {...anchorProps} className="definition-card">
          <span>Definition</span>
          <h4>
            <HandwrittenText text={block.term} enabled={handwritten} />
          </h4>
          <p>
            <HandwrittenText text={block.definition} enabled={handwritten} />
          </p>
          {citationFooter}
        </section>
      );
    case "equation":
      return (
        <section {...anchorProps} className="equation-card">
          <MathExpression latex={block.latex} />
          <p>
            <HandwrittenText text={block.explanation} enabled={handwritten} />
          </p>
          {citationFooter}
        </section>
      );
    case "example":
      return (
        <section {...anchorProps} className="example-card">
          <span>Professor’s example</span>
          <h4>
            <HandwrittenText text={block.title} enabled={handwritten} />
          </h4>
          <p>
            <HandwrittenText text={block.body} enabled={handwritten} />
          </p>
          <ol>
            {block.steps.map((step) => (
              <li key={step}>
                <HandwrittenText text={step} enabled={handwritten} />
              </li>
            ))}
          </ol>
          {citationFooter}
        </section>
      );
    case "warning":
      return (
        <section {...anchorProps} className="warning-card">
          <TriangleAlert size={19} />
          <div>
            <h4>
              <HandwrittenText text={block.title} enabled={handwritten} />
            </h4>
            <p>
              <HandwrittenText text={block.body} enabled={handwritten} />
            </p>
            {citationFooter}
          </div>
        </section>
      );
    case "examCue":
      return (
        <section {...anchorProps} className="exam-card">
          <span>{block.explicit ? "Explicit exam cue" : "Inferred emphasis"}</span>
          <p>
            <HandwrittenText text={block.body} enabled={handwritten} />
          </p>
          {citationFooter}
        </section>
      );
    case "diagram":
      return (
        <section {...anchorProps} className="diagram-card">
          <h4>
            <HandwrittenText text={block.title} enabled={handwritten} />
          </h4>
          <StepSizeDiagram />
          <p className="diagram-alt">
            <HandwrittenText text={block.alt} enabled={handwritten} />
          </p>
          {citationFooter}
        </section>
      );
    case "code":
      return (
        <section {...anchorProps} className="code-card">
          <pre>
            <code>{block.code}</code>
          </pre>
          <p>
            <HandwrittenText text={block.explanation} enabled={handwritten} />
          </p>
          {citationFooter}
        </section>
      );
    case "transcriptExcerpt":
      return (
        <blockquote {...anchorProps}>
          “<HandwrittenText text={block.text} enabled={handwritten} />”
          <footer>
            {block.speaker} · {formatTimestamp(block.startMs)}
          </footer>
        </blockquote>
      );
    case "reconstruction":
      return (
        <section {...anchorProps} className="reconstruction-card">
          <div className="reconstruction-label">
            <TriangleAlert size={16} />
            Contextual reconstruction · {Math.round(block.confidence * 100)}%
          </div>
          <p>
            <HandwrittenText text={block.body} enabled={handwritten} />
          </p>
          <small>This describes likely meaning, not recovered verbatim speech.</small>
          {citationFooter}
        </section>
      );
    case "audioClip": {
      const clip = clips.find((candidate) => candidate.id === block.clipId);
      if (!clip) return null;
      const localized = localClipIds.includes(clip.id);
      return (
        <section {...anchorProps} className="inline-audio-card">
          <button
            className="play-button"
            type="button"
            aria-label="Play clip"
            onClick={() => void playClip(clip)}
          >
            <CirclePlay size={26} />
          </button>
          <div>
            <strong>{block.caption}</strong>
            <span>
              {formatTimestamp(clip.startMs)}–{formatTimestamp(clip.endMs)}
            </span>
          </div>
          <button
            className={`localize-button ${localized ? "localized" : ""}`}
            type="button"
            onClick={() => void localizeClip(clip)}
          >
            {localized ? <Check size={15} /> : <HardDriveDownload size={15} />}
            {localized ? "Available offline" : "Save locally"}
          </button>
        </section>
      );
    }
  }
}

function TranscriptViewPanel({
  segments,
  view,
  setView,
}: {
  segments: DemoWorkspace["transcript"];
  view: TranscriptView;
  setView: (view: TranscriptView) => void;
}) {
  return (
    <>
      <div className="panel-toolbar transcript-toolbar">
        <div className="segmented-control" aria-label="Transcript layer">
          {(["evidence", "corrected", "focused"] as const).map((candidate) => (
            <button
              key={candidate}
              type="button"
              className={candidate === view ? "active" : ""}
              onClick={() => setView(candidate)}
            >
              {candidate === "evidence"
                ? "Evidence"
                : candidate === "corrected"
                  ? "Corrected"
                  : "Professor focus"}
            </button>
          ))}
        </div>
        <span className="version-pill">
          {view === "evidence"
            ? "Immutable ASR"
            : view === "corrected"
              ? "5 revisions"
              : "1 side conversation collapsed"}
        </span>
      </div>
      <div className="transcript-list">
        {segments.map((segment) => {
          const text =
            view === "evidence"
              ? segment.evidenceText
              : view === "corrected"
                ? segment.correctedText
                : segment.focusedText;
          return (
            <article
              id={`transcript-segment-${segment.id}`}
              data-transcript-segment-id={segment.id}
              className={`transcript-row role-${segment.speakerRole} ${
                segment.reconstruction ? "has-reconstruction" : ""
              }`}
              key={segment.id}
            >
              <button className="timestamp-button" type="button">
                {formatTimestamp(segment.startMs)}
              </button>
              <div className="speaker-marker">
                <span>{segment.speakerLabel.slice(0, 2).toUpperCase()}</span>
              </div>
              <div className="transcript-content">
                <div className="speaker-line">
                  <strong>{segment.speakerLabel}</strong>
                  <span>
                    {speakerRoleDisplay(
                      segment.speakerRole,
                      segment.speakerConfidence,
                    )}
                  </span>
                  <span>{turnKindDisplay(segment.turnKind)}</span>
                  {speakerConfidenceDisplay(segment.speakerConfidence) ? (
                    <span className="confidence">
                      {speakerConfidenceDisplay(segment.speakerConfidence)}
                    </span>
                  ) : null}
                </div>
                <p>{text}</p>
                {segment.revisions.length && view !== "evidence" ? (
                  <details>
                    <summary>{segment.revisions.length} evidence-backed revision</summary>
                    {segment.revisions.map((revision) => (
                      <div className="revision-diff" key={revision.id}>
                        <del>{revision.originalText}</del>
                        <ins>{revision.revisedText}</ins>
                        <small>
                          {machineLabelDisplay(revision.reason)} ·{" "}
                          {Math.round(revision.confidence * 100)}%
                        </small>
                      </div>
                    ))}
                  </details>
                ) : null}
                {segment.reconstruction ? (
                  <div className="inline-reconstruction">
                    <TriangleAlert size={15} />
                    <div>
                      <strong>
                        {machineLabelDisplay(segment.reconstruction.kind)} ·{" "}
                        {Math.round(segment.reconstruction.confidence * 100)}%
                      </strong>
                      <p>{segment.reconstruction.bestInterpretation}</p>
                      <small>Likely meaning; exact words were not recovered.</small>
                    </div>
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function ConceptGraph({ data }: { data: DemoWorkspace }) {
  const positions: Record<string, { x: number; y: number }> = {
    "concept-objective": { x: 110, y: 230 },
    "concept-gradient": { x: 305, y: 125 },
    "concept-negative-gradient": { x: 520, y: 78 },
    "concept-learning-rate": { x: 500, y: 260 },
    "concept-smoothness": { x: 300, y: 355 },
    "concept-stability": { x: 720, y: 245 },
    "concept-overshoot": { x: 700, y: 390 },
  };
  return (
    <div className="graph-view">
      <div className="panel-toolbar">
        <div>
          <span className="toolbar-label">Course model</span>
          <strong>Lecture 8 concept relationships</strong>
        </div>
        <span className="version-pill">{data.concepts.length} concepts · 5 relationships</span>
      </div>
      <div className="graph-canvas">
        <svg viewBox="0 0 850 480" role="img" aria-label="Concept relationship graph">
          <defs>
            <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
              <path d="M0,0 L0,6 L8,3 z" fill="#9aa3b6" />
            </marker>
          </defs>
          {data.conceptEdges.map((edge) => {
            const source = positions[edge.sourceConceptId];
            const target = positions[edge.targetConceptId];
            if (!source || !target) return null;
            return (
              <g key={edge.id}>
                <line
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  stroke="#c4cad5"
                  strokeWidth="2"
                  markerEnd="url(#arrow)"
                />
                <text
                  x={(source.x + target.x) / 2}
                  y={(source.y + target.y) / 2 - 8}
                  textAnchor="middle"
                  className="edge-label"
                >
                  {edge.kind.toLowerCase().replaceAll("_", " ")}
                </text>
              </g>
            );
          })}
          {data.concepts.map((concept) => {
            const position = positions[concept.id];
            if (!position) return null;
            return (
              <g key={concept.id} transform={`translate(${position.x}, ${position.y})`}>
                <circle
                  r={concept.kind === "misconception" ? 44 : 50}
                  className={`concept-node kind-${concept.kind}`}
                />
                <text textAnchor="middle" className="node-label">
                  {wrapSvgText(concept.label).map((line, index) => (
                    <tspan key={line} x="0" dy={index === 0 ? "-0.2em" : "1.15em"}>
                      {line}
                    </tspan>
                  ))}
                </text>
                <text y="69" textAnchor="middle" className="mastery-label">
                  {Math.round((concept.mastery ?? 0) * 100)}% mastery
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="graph-legend">
        <span><i className="legend-dot strong" /> Strong mastery</span>
        <span><i className="legend-dot developing" /> Developing</span>
        <span><i className="legend-dot gap" /> Prerequisite gap</span>
      </div>
    </div>
  );
}

function StudyView({ data }: { data: DemoWorkspace }) {
  const weak = [...data.mastery].sort((a, b) => a.mastery - b.mastery);
  return (
    <div className="study-view">
      <div className="study-hero">
        <div>
          <span className="eyebrow">Adaptive study plan</span>
          <h2>Your next 25 minutes</h2>
          <p>
            Strengthen the smoothness-to-stability connection before moving to momentum.
          </p>
        </div>
        <div className="study-time">25<span>min</span></div>
      </div>
      <div className="study-plan">
        <StudyStep number="01" time="4 min" title="Replay the stability cue" detail="Listen at 79:32 and restate the professor’s claim." />
        <StudyStep number="02" time="8 min" title="Repair the prerequisite gap" detail="Review how a gradient bound constrains local change." />
        <StudyStep number="03" time="10 min" title="Diagnose overshooting" detail={data.notes.exercises[0]?.prompt ?? ""} />
        <StudyStep number="04" time="3 min" title="Retrieval check" detail="Explain why η is not merely a speed control without looking at notes." />
      </div>
      <section className="mastery-section">
        <div className="section-title-row">
          <div>
            <span className="eyebrow">Course mastery</span>
            <h3>Concepts needing attention</h3>
          </div>
          <button className="ghost-button" type="button">View full mastery graph</button>
        </div>
        <div className="mastery-list">
          {weak.slice(0, 5).map((state) => (
            <div className="mastery-row" key={state.conceptId}>
              <div>
                <strong>{state.label}</strong>
                <span>{state.commonErrors[0] ?? "Ready for another retrieval attempt"}</span>
              </div>
              <div className="mastery-meter">
                <span style={{ width: `${Math.round(state.mastery * 100)}%` }} />
              </div>
              <b>{Math.round(state.mastery * 100)}%</b>
            </div>
          ))}
        </div>
      </section>
      <section className="exercise-grid">
        {data.notes.exercises.map((exercise) => (
          <article key={exercise.id} className="exercise-card">
            <span>{exercise.kind.replaceAll("_", " ")} · level {exercise.difficulty}</span>
            <h4>{exercise.prompt}</h4>
            <details>
              <summary>Show hints</summary>
              <ul>
                {exercise.hints.map((hint) => <li key={hint}>{hint}</li>)}
              </ul>
            </details>
            <button type="button">Start exercise <ChevronRight size={15} /></button>
          </article>
        ))}
      </section>
    </div>
  );
}

function QueryAnswer({ answer }: { answer: QueryResponse }) {
  return (
    <div className="query-answer">
      <div className="answer-confidence">
        <Check size={14} /> {Math.round(answer.confidence * 100)}% grounded
      </div>
      <p>{answer.answer}</p>
      {answer.limitations.map((limitation) => (
        <small key={limitation}>{limitation}</small>
      ))}
      <div className="citation-row">
        {answer.citations.map((citation) => (
          <button type="button" key={citation.id}>
            <Link2 size={12} /> {citation.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepSizeDiagram() {
  return (
    <div className="step-diagram" aria-label="Learning rate behavior diagram">
      <div className="diagram-stage stage-safe">
        <span>Small η</span>
        <strong>Stable, slow</strong>
        <div className="steps-line short"><i /><i /><i /><i /></div>
      </div>
      <ChevronRight />
      <div className="diagram-stage stage-good">
        <span>Moderate η</span>
        <strong>Efficient descent</strong>
        <div className="steps-line medium"><i /><i /><i /></div>
      </div>
      <ChevronRight />
      <div className="diagram-stage stage-risk">
        <span>Large η</span>
        <strong>Overshoot</strong>
        <div className="steps-line long"><i /><i /><i /></div>
      </div>
    </div>
  );
}

function ClipRow({
  clip,
  localized,
  onLocalize,
  onPlay,
}: {
  clip: AudioClipManifest;
  localized: boolean;
  onLocalize: () => void;
  onPlay: () => void;
}) {
  return (
    <div className="clip-row">
      <button
        className="mini-play"
        type="button"
        aria-label={`Play ${clip.title}`}
        onClick={onPlay}
      >
        <CirclePlay size={22} />
      </button>
      <div>
        <strong>{clip.title}</strong>
        <span>
          {formatTimestamp(clip.startMs)} · {Math.round((clip.endMs - clip.startMs) / 1000)} sec
        </span>
      </div>
      <button
        className={localized ? "clip-local localized" : "clip-local"}
        type="button"
        onClick={onLocalize}
        aria-label={localized ? "Clip saved locally" : "Save clip locally"}
      >
        {localized ? <Check size={15} /> : <HardDriveDownload size={15} />}
      </button>
    </div>
  );
}

function SourceRow({
  icon,
  label,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <div className="source-row">
      <span>{icon}</span>
      <strong>{label}</strong>
      <small>{detail}</small>
    </div>
  );
}

function StudyStep({
  number,
  time,
  title,
  detail,
}: {
  number: string;
  time: string;
  title: string;
  detail: string;
}) {
  return (
    <article className="study-step">
      <span className="step-number">{number}</span>
      <div>
        <span className="step-time">{time}</span>
        <h4>{title}</h4>
        <p>{detail}</p>
      </div>
      <button type="button"><CirclePlay size={21} /></button>
    </article>
  );
}

function NavItem({
  icon,
  label,
  active = false,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: string;
}) {
  return (
    <button className={`nav-item ${active ? "active" : ""}`} type="button">
      {icon}
      <span>{label}</span>
      {badge ? <b>{badge}</b> : null}
    </button>
  );
}

function ViewTab({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={active ? "active" : ""}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}

function wrapSvgText(value: string): string[] {
  const words = value.split(" ");
  if (words.length <= 2) return [value];
  const midpoint = Math.ceil(words.length / 2);
  return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")];
}

function focusLinkedElement(id: string) {
  window.setTimeout(() => {
    const element = document.getElementById(id);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.classList.add("linked-ink-target");
    window.setTimeout(() => element.classList.remove("linked-ink-target"), 1800);
  }, 50);
}
