"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  CloudUpload,
  FileAudio,
  FileText,
  LoaderCircle,
  NotebookPen,
  Play,
  Plus,
  Search,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import type {
  LiveLecture,
  LiveTranscriptSegment,
  LiveWorkspaceData,
} from "@/lib/live-data";
import {
  courseOptionDisplay,
  lectureTitleDisplay,
  processingStageDisplay,
  sourceNameDisplay,
  statusDisplay,
  workspaceNameDisplay,
} from "@/lib/live-display";
import {
  speakerConfidenceDisplay,
  speakerRoleDisplay,
} from "@/lib/speaker-display";
import { createClient } from "@/utils/supabase/client";

type BusyState = { lectureId: string; action: "upload" | "process" } | null;
type TranscriptLayer = "corrected" | "evidence" | "focused";

export function LiveDashboard({ data }: { data: LiveWorkspaceData }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(data.courses[0]?.id ?? "");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [requestedLectureId, setRequestedLectureId] = useState(
    () => data.lectures.find((lecture) => lecture.status === "ready")?.id ?? data.lectures[0]?.id ?? "",
  );
  const [transcriptLayer, setTranscriptLayer] = useState<TranscriptLayer>("corrected");
  const [transcriptQuery, setTranscriptQuery] = useState("");

  useEffect(() => {
    const active = data.lectures.some((lecture) =>
      ["queued", "processing"].includes(lecture.status),
    );
    if (!active) return;
    const timer = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [data.lectures, router]);

  const selectedLectureId = data.lectures.some(
    (lecture) => lecture.id === requestedLectureId,
  )
    ? requestedLectureId
    : data.lectures.find((lecture) => lecture.status === "ready")?.id ??
      data.lectures[0]?.id ??
      "";

  const selectedLecture = useMemo(
    () => data.lectures.find((lecture) => lecture.id === selectedLectureId) ?? null,
    [data.lectures, selectedLectureId],
  );

  const visibleTranscript = useMemo(() => {
    const term = transcriptQuery.trim().toLowerCase();
    return (selectedLecture?.transcriptSegments ?? [])
      .filter(
        (segment) =>
          transcriptLayer !== "focused" || !segment.collapsedInFocusedView,
      )
      .filter((segment) => {
        if (!term) return true;
        return (
          segmentText(segment, transcriptLayer).toLowerCase().includes(term) ||
          segment.label.toLowerCase().includes(term) ||
          formatTimestamp(segment.startMs).includes(term)
        );
      });
  }, [selectedLecture, transcriptLayer, transcriptQuery]);

  async function createLecture() {
    if (!title.trim() || !courseId) return;
    setCreating(true);
    setMessage(null);
    const response = await fetch("/api/v1/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: data.workspace.id,
        courseId,
        title: title.trim(),
        occurredAt: new Date().toISOString(),
      }),
    });
    const payload = (await response.json()) as { data?: { id?: string }; error?: string };
    if (!response.ok) {
      setMessage(payload.error ?? "Could not create lecture.");
    } else {
      setTitle("");
      if (payload.data?.id) setRequestedLectureId(payload.data.id);
      router.refresh();
    }
    setCreating(false);
  }

  async function uploadLecture(lectureId: string, file: File) {
    setBusy({ lectureId, action: "upload" });
    setMessage(`Hashing and uploading ${file.name}...`);
    try {
      const sha256 = await digestFile(file);
      const prepare = await fetch(`/api/v1/lectures/${lectureId}/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: data.workspace.id,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          byteSize: file.size,
          sha256,
        }),
      });
      const prepared = (await prepare.json()) as {
        data?: { bucket: string; objectPath: string; token: string };
        error?: string;
      };
      if (!prepare.ok || !prepared.data) {
        throw new Error(prepared.error ?? "Could not prepare upload.");
      }

      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from(prepared.data.bucket)
        .uploadToSignedUrl(
          prepared.data.objectPath,
          prepared.data.token,
          file,
          { contentType: file.type || "application/octet-stream" },
        );
      if (uploadError) throw uploadError;

      const complete = await fetch(`/api/v1/lectures/${lectureId}/uploads`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: data.workspace.id,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          byteSize: file.size,
          sha256,
          bucket: prepared.data.bucket,
          objectPath: prepared.data.objectPath,
        }),
      });
      const completed = (await complete.json()) as { error?: string };
      if (!complete.ok) {
        throw new Error(completed.error ?? "Could not register uploaded source.");
      }
      setMessage(`${file.name} is stored privately and ready to process.`);
      setRequestedLectureId(lectureId);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  }

  async function processLecture(lectureId: string) {
    setBusy({ lectureId, action: "process" });
    setMessage("Starting lecture processing...");
    const response = await fetch(`/api/v1/lectures/${lectureId}/process`, {
      method: "POST",
    });
    const payload = (await response.json()) as { error?: string };
    setMessage(
      response.ok
        ? "Lecture processing has started. Status will refresh automatically."
        : payload.error ?? "Could not queue processing.",
    );
    setBusy(null);
    setRequestedLectureId(lectureId);
    router.refresh();
  }

  const totalSegments = selectedLecture?.transcriptSegments.length ?? 0;
  const readyCount = data.lectures.filter((lecture) => lecture.status === "ready").length;
  const workspaceName = workspaceNameDisplay(data.workspace.name);

  return (
    <main className="live-dashboard">
      <header className="live-header">
        <div>
          <span className="live-kicker">Lecture workspace</span>
          <h1>{workspaceName}</h1>
          <p>
            Create lectures, attach audio or video, process the source, and review the
            resulting transcript before taking or revising notes.
          </p>
        </div>
        <div className="live-header-stats" aria-label="Workspace status">
          <span className="live-mode-badge">Workspace</span>
          <span>{data.lectures.length} lectures</span>
          <span>{readyCount} ready</span>
        </div>
      </header>

      <section className="live-create-card" aria-label="Create lecture">
        <div>
          <h2>Create a lecture</h2>
          <p>Add the lecture first, then upload or record its source audio.</p>
        </div>
        <select
          aria-label="Course"
          suppressHydrationWarning
          value={courseId}
          onChange={(event) => setCourseId(event.target.value)}
        >
          {data.courses.map((course) => (
            <option key={course.id} value={course.id}>
              {courseOptionDisplay(course)}
            </option>
          ))}
        </select>
        <input
          aria-label="Lecture title"
          suppressHydrationWarning
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Lecture title"
        />
        <button
          type="button"
          onClick={() => void createLecture()}
          disabled={creating || !title.trim() || !courseId}
        >
          {creating ? <LoaderCircle className="spin" size={17} /> : <Plus size={17} />}
          Create
        </button>
      </section>

      {message ? (
        <div className="live-message" aria-live="polite">
          {message}
        </div>
      ) : null}

      <section className="live-workbench">
        <aside className="live-library-panel" aria-label="Lectures">
          <div className="live-section-heading">
            <h2>Lectures</h2>
            <span>{data.lectures.length}</span>
          </div>
          <div className="live-library-list">
            {data.lectures.length ? (
              data.lectures.map((lecture) => (
                <button
                  className={`live-library-item ${
                    lecture.id === selectedLectureId ? "active" : ""
                  }`}
                  key={lecture.id}
                  type="button"
                  onClick={() => setRequestedLectureId(lecture.id)}
                >
                  <span className={`live-status live-status-${lecture.status}`}>
                    {statusDisplay(lecture.status)}
                  </span>
                  <strong>{lectureTitleDisplay(lecture)}</strong>
                  <small>{sourceNameDisplay(lecture.sourceAsset)}</small>
                  <span className="live-library-meta">
                    {lecture.transcriptSegmentCount
                      ? `${lecture.transcriptSegmentCount} segments through ${formatTimestamp(
                          lecture.transcriptEndMs ?? 0,
                        )}`
                      : lecture.run?.currentStage
                        ? `Processing: ${processingStageDisplay(lecture.run.currentStage)}`
                        : "No transcript yet"}
                  </span>
                </button>
              ))
            ) : (
              <div className="live-empty live-empty-tight">
                No lectures yet. Create one above, then upload source audio.
              </div>
            )}
          </div>
        </aside>

        <section className="live-review-panel" aria-label="Selected lecture review">
          {selectedLecture ? (
            <>
              <LectureReviewHeader
                busy={busy}
                lecture={selectedLecture}
                onProcess={processLecture}
                onUpload={uploadLecture}
              />

              <div className="live-review-grid">
                <section className="live-transcript-panel" aria-label="Transcript">
                  <div className="live-transcript-toolbar">
                    <div>
                      <span className="live-kicker">Transcript</span>
                      <h2>Full processed text</h2>
                      <p>
                        Showing {visibleTranscript.length} of {totalSegments} segments
                        {selectedLecture.transcriptEndMs
                          ? ` through ${formatTimestamp(selectedLecture.transcriptEndMs)}`
                          : ""}
                        .
                      </p>
                    </div>
                    <label className="live-search-box">
                      <Search size={16} />
                      <span className="sr-only">Search transcript</span>
                      <input
                        suppressHydrationWarning
                        value={transcriptQuery}
                        onChange={(event) => setTranscriptQuery(event.target.value)}
                        placeholder="Search transcript"
                      />
                    </label>
                  </div>

                  <div className="live-layer-tabs" role="tablist" aria-label="Transcript layer">
                    {(["corrected", "evidence", "focused"] as const).map((layer) => (
                      <button
                        key={layer}
                        type="button"
                        role="tab"
                        aria-selected={transcriptLayer === layer}
                        className={transcriptLayer === layer ? "active" : ""}
                        onClick={() => setTranscriptLayer(layer)}
                      >
                        {layer === "corrected"
                          ? "Corrected"
                          : layer === "evidence"
                            ? "Raw ASR"
                            : "Focused"}
                      </button>
                    ))}
                  </div>

                  {visibleTranscript.length ? (
                    <div className="live-full-transcript">
                      {visibleTranscript.map((segment) => (
                        <TranscriptSegmentRow
                          key={segment.id}
                          layer={transcriptLayer}
                          segment={segment}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="live-empty live-empty-tight">
                      {totalSegments
                        ? "No transcript rows match that filter."
                        : "No transcript rows have been written for this lecture yet."}
                    </div>
                  )}
                </section>

                <aside className="live-side-panel">
                  <section className="live-insight-card live-notes-card">
                    <div className="live-card-title">
                      <NotebookPen size={17} />
                      <div>
                        <strong>Notebook</strong>
                        <span>Write notes on a dedicated page for this lecture.</span>
                      </div>
                    </div>
                    <p>
                      The notes workspace keeps the writing surface primary, with
                      recording controls and transcript links beside the page.
                    </p>
                    <Link href={`/notes/${selectedLecture.id}` as Route}>
                      Open notes
                      <ArrowRight size={15} />
                    </Link>
                  </section>
                </aside>
              </div>
            </>
          ) : (
            <div className="live-empty">
              Create a lecture to start a live review workspace.
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

function LectureReviewHeader({
  busy,
  lecture,
  onProcess,
  onUpload,
}: {
  busy: BusyState;
  lecture: LiveLecture;
  onProcess: (lectureId: string) => Promise<void>;
  onUpload: (lectureId: string, file: File) => Promise<void>;
}) {
  const uploadBusy = busy?.lectureId === lecture.id && busy.action === "upload";
  const processBusy = busy?.lectureId === lecture.id && busy.action === "process";
  const durationMs = lecture.durationMs ?? lecture.transcriptEndMs;
  const coveragePercent =
    durationMs && lecture.transcriptEndMs
      ? Math.min(100, Math.round((lecture.transcriptEndMs / durationMs) * 100))
      : 0;

  return (
    <header className="live-review-header">
      <div className="live-review-title">
        <span className={`live-status live-status-${lecture.status}`}>
          {statusDisplay(lecture.status)}
        </span>
        <h2>{lectureTitleDisplay(lecture)}</h2>
        <p>
          {lecture.sourceAsset
            ? sourceNameDisplay(lecture.sourceAsset, { includeSize: true })
            : "Upload a source file before processing."}
        </p>
      </div>

      <div className="live-review-actions">
        <Link className="live-secondary-link" href={`/notes/${lecture.id}` as Route}>
          <NotebookPen size={16} />
          Open notes
        </Link>
        <label className="live-upload-button">
          {uploadBusy ? <LoaderCircle className="spin" size={16} /> : <CloudUpload size={16} />}
          {lecture.sourceAsset ? "Replace source" : "Upload source"}
          <input
            type="file"
            accept="audio/*,video/*"
            aria-label={lecture.sourceAsset ? "Replace source file" : "Upload source file"}
            suppressHydrationWarning
            disabled={Boolean(busy)}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onUpload(lecture.id, file);
              event.target.value = "";
            }}
          />
        </label>
        <button
          type="button"
          disabled={!lecture.sourceAsset || Boolean(busy)}
          onClick={() => void onProcess(lecture.id)}
        >
          {processBusy ? <LoaderCircle className="spin" size={16} /> : <Play size={16} />}
          Process
        </button>
      </div>

      <div className="live-progress-summary">
        <MetricCard
          icon={<Clock3 size={17} />}
          label="Duration"
          value={durationMs ? formatDuration(durationMs) : "Unknown"}
        />
        <MetricCard
          icon={<FileText size={17} />}
          label="Transcript"
          value={
            lecture.transcriptEndMs
              ? `through ${formatTimestamp(lecture.transcriptEndMs)}`
              : "none yet"
          }
        />
        <MetricCard
          icon={<CheckCircle2 size={17} />}
          label="Segments"
          value={String(lecture.transcriptSegmentCount)}
        />
        <MetricCard
          icon={<FileAudio size={17} />}
          label="Processing"
          value={processingStageDisplay(
            lecture.run?.currentStage ?? lecture.run?.status ?? lecture.status,
          )}
        />
      </div>

      <div className="live-progress-track" aria-label={`Processing progress ${Math.round(lecture.processingProgress * 100)}%`}>
        <span style={{ width: `${Math.round(lecture.processingProgress * 100)}%` }} />
      </div>

      {lecture.transcriptEndMs && durationMs ? (
        <p className="live-coverage-note">
          Transcript coverage: {coveragePercent}% of known duration.
        </p>
      ) : null}

      {lecture.run?.error ? (
        <div className="live-run-error-box" role="alert">
          <AlertTriangle size={17} />
          <span>{String(lecture.run.error.message ?? "Processing failed")}</span>
        </div>
      ) : null}
    </header>
  );
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="live-metric-card">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function TranscriptSegmentRow({
  layer,
  segment,
}: {
  layer: TranscriptLayer;
  segment: LiveTranscriptSegment;
}) {
  const roleLabel = speakerRoleDisplay(segment.role, segment.confidence);
  const confidenceLabel = speakerConfidenceDisplay(segment.confidence);

  return (
    <article className={`live-transcript-row live-role-${segment.role}`}>
      <div className="live-transcript-time">
        <span>{formatTimestamp(segment.startMs)}</span>
        <small>{formatSegmentDuration(segment.startMs, segment.endMs)}</small>
      </div>
      <div className="live-transcript-body">
        <div className="live-speaker-line">
          <strong>{segment.label}</strong>
          <span>{roleLabel}</span>
          {confidenceLabel ? <span>{confidenceLabel}</span> : null}
          {segment.collapsedInFocusedView ? <span>collapsed in focused view</span> : null}
        </div>
        <p>{segmentText(segment, layer)}</p>
      </div>
    </article>
  );
}

async function digestFile(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function segmentText(segment: LiveTranscriptSegment, layer: TranscriptLayer) {
  if (layer === "evidence") return segment.evidenceText;
  if (layer === "focused") return segment.focusedText ?? segment.text;
  return segment.text;
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function formatSegmentDuration(startMs: number, endMs: number) {
  return formatDuration(Math.max(0, endMs - startMs));
}

function formatTimestamp(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds,
    ).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}
