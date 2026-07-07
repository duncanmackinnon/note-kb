"use client";

import type { SpeakerRole, TranscriptSegment, TurnKind } from "@note-kb/contracts";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock3,
  FileAudio,
  FileText,
  LoaderCircle,
  Map,
  Mic,
  Pause,
  PenLine,
  Play,
  Radio,
  Search,
  Square,
  ZoomIn,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { InkNotebook, type InkLinkContext } from "@/components/ink-notebook";
import { createBrowserId } from "@/lib/browser-id";
import type {
  LiveLecture,
  LiveTranscriptSegment,
  LiveWorkspaceData,
} from "@/lib/live-data";
import {
  courseDisplayName,
  lectureTitleDisplay,
  statusDisplay,
  workspaceNameDisplay,
} from "@/lib/live-display";
import { createClient } from "@/utils/supabase/client";

type ZoomMode = "overview" | "write" | "detail";
type RecorderState = "idle" | "requesting" | "recording" | "paused" | "uploading" | "uploaded" | "error";

const zoomModes: {
  value: ZoomMode;
  label: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    value: "overview",
    label: "Overview",
    description: "Lecture map",
    icon: <Map size={16} />,
  },
  {
    value: "write",
    label: "Write",
    description: "Maximum page space",
    icon: <PenLine size={16} />,
  },
  {
    value: "detail",
    label: "Detail",
    description: "Evidence links",
    icon: <ZoomIn size={16} />,
  },
];

const speakerRoles = new Set<SpeakerRole>([
  "professor",
  "likely_professor",
  "student",
  "unknown",
]);

const turnKinds = new Set<TurnKind>([
  "professor_speech",
  "relevant_question",
  "clarification_request",
  "student_answer",
  "administrative_exchange",
  "side_conversation",
  "noise",
  "uncertain",
]);

export function LiveNotesWorkspace({
  data,
  initialLectureId,
}: {
  data: LiveWorkspaceData;
  initialLectureId?: string;
}) {
  const router = useRouter();
  const [selectedLectureId, setSelectedLectureId] = useState(
    () =>
      data.lectures.find((lecture) => lecture.id === initialLectureId)?.id ??
      data.lectures.find((lecture) => lecture.status === "ready")?.id ??
      data.lectures[0]?.id ??
      "",
  );
  const [zoomMode, setZoomMode] = useState<ZoomMode>("write");
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [recorderState, setRecorderState] = useState<RecorderState>("idle");
  const [recorderMessage, setRecorderMessage] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [autoProcess, setAutoProcess] = useState(true);
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedBeforeResumeRef = useRef(0);
  const activeStartedAtRef = useRef<number | null>(null);
  const finalElapsedRef = useRef(0);

  const selectedLecture = useMemo(
    () => data.lectures.find((lecture) => lecture.id === selectedLectureId) ?? null,
    [data.lectures, selectedLectureId],
  );
  const selectedCourse = selectedLecture
    ? data.courses.find((course) => course.id === selectedLecture.courseId) ?? null
    : null;

  const contractTranscript = useMemo(
    () =>
      selectedLecture
        ? selectedLecture.transcriptSegments.map((segment) =>
            toContractTranscriptSegment(segment),
          )
        : [],
    [selectedLecture],
  );

  const selectedSegment = useMemo(
    () =>
      selectedSegmentId
        ? selectedLecture?.transcriptSegments.find((segment) => segment.id === selectedSegmentId) ??
          null
        : null,
    [selectedLecture, selectedSegmentId],
  );

  const nearbySegments = useMemo(() => {
    if (!selectedLecture?.transcriptSegments.length) return [];
    const targetMs = selectedSegment?.startMs ?? elapsedMs;
    return [...selectedLecture.transcriptSegments]
      .sort(
        (left, right) =>
          Math.abs(left.startMs - targetMs) - Math.abs(right.startMs - targetMs),
      )
      .slice(0, 6)
      .sort((left, right) => left.startMs - right.startMs);
  }, [elapsedMs, selectedLecture, selectedSegment]);

  useEffect(() => {
    if (recorderState !== "recording") return;
    const timer = window.setInterval(() => {
      setElapsedMs(getLiveElapsed());
    }, 250);
    return () => window.clearInterval(timer);
  }, [recorderState]);

  function chooseLecture(lectureId: string) {
    setSelectedSegmentId(null);
    setSelectedLectureId(lectureId);
    router.push(`/notes/${lectureId}` as Route);
  }

  function getLiveElapsed() {
    const startedAt = activeStartedAtRef.current;
    if (startedAt === null) return elapsedBeforeResumeRef.current;
    return elapsedBeforeResumeRef.current + Date.now() - startedAt;
  }

  async function startRecording() {
    if (!selectedLecture) return;
    if (typeof window === "undefined") return;
    if (!window.isSecureContext) {
      setRecorderState("error");
      setRecorderMessage(
        "Microphone capture requires HTTPS or localhost. Open the app on localhost, or serve the LAN URL over trusted HTTPS for tablet recording.",
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecorderState("error");
      setRecorderMessage("This browser does not expose microphone recording APIs.");
      return;
    }

    setRecorderState("requesting");
    setRecorderMessage("Requesting microphone access...");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const mimeType = preferredAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      const recordingId = createBrowserId("live-recording");
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      mediaStreamRef.current = stream;
      elapsedBeforeResumeRef.current = 0;
      activeStartedAtRef.current = Date.now();
      finalElapsedRef.current = 0;
      setElapsedMs(0);
      setActiveRecordingId(recordingId);

      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        void finalizeRecording(
          selectedLecture.id,
          recordingId,
          recorder.mimeType || mimeType,
          finalElapsedRef.current,
        );
      });
      recorder.addEventListener("error", () => {
        stopMediaTracks();
        setRecorderState("error");
        setRecorderMessage("The browser stopped the recorder after an internal error.");
      });

      recorder.start(1000);
      setRecorderState("recording");
      setRecorderMessage("Recording. You can keep writing on the page.");
    } catch (error) {
      stopMediaTracks();
      setRecorderState("error");
      setRecorderMessage(
        error instanceof Error ? error.message : "Microphone access was not granted.",
      );
    }
  }

  function pauseRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== "recording") return;
    elapsedBeforeResumeRef.current = getLiveElapsed();
    activeStartedAtRef.current = null;
    recorder.pause();
    setElapsedMs(elapsedBeforeResumeRef.current);
    setRecorderState("paused");
    setRecorderMessage("Recording paused. New strokes will not receive recording-time anchors.");
  }

  function resumeRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== "paused") return;
    activeStartedAtRef.current = Date.now();
    recorder.resume();
    setRecorderState("recording");
    setRecorderMessage("Recording resumed.");
  }

  function stopRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    const finalElapsed = getLiveElapsed();
    finalElapsedRef.current = finalElapsed;
    elapsedBeforeResumeRef.current = finalElapsed;
    activeStartedAtRef.current = null;
    setElapsedMs(finalElapsed);
    setRecorderState("uploading");
    setRecorderMessage("Finalizing recording...");
    recorder.stop();
  }

  async function finalizeRecording(
    lectureId: string,
    recordingId: string,
    mimeType: string,
    finalElapsed: number,
  ) {
    const chunks = chunksRef.current;
    chunksRef.current = [];
    mediaRecorderRef.current = null;
    stopMediaTracks();

    if (!chunks.length) {
      setRecorderState("error");
      setRecorderMessage("No audio data was captured.");
      return;
    }

    const type = mimeType || chunks[0]?.type || "audio/webm";
    const blob = new Blob(chunks, { type });
    const file = new File(
      [blob],
      `lecture-recording-${new Date().toISOString().replace(/[:.]/g, "-")}.${extensionForMimeType(
        type,
      )}`,
      { type },
    );

    try {
      setRecorderMessage(`Uploading ${formatDuration(finalElapsed)} recording...`);
      await uploadLectureSource(lectureId, file);
      if (autoProcess) {
        setRecorderMessage("Recording uploaded. Queueing transcript processing...");
        await processLecture(lectureId);
      }
      setRecorderState("uploaded");
      setRecorderMessage(
        autoProcess
          ? "Recording uploaded and queued for processing."
          : "Recording uploaded. Process it from the lecture dashboard when ready.",
      );
      setActiveRecordingId(recordingId);
      router.refresh();
    } catch (error) {
      setRecorderState("error");
      setRecorderMessage(
        error instanceof Error ? error.message : "Recording upload failed.",
      );
    }
  }

  function stopMediaTracks() {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  }

  async function uploadLectureSource(lectureId: string, file: File) {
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
      throw new Error(prepared.error ?? "Could not prepare the upload.");
    }

    const supabase = createClient();
    const { error: uploadError } = await supabase.storage
      .from(prepared.data.bucket)
      .uploadToSignedUrl(prepared.data.objectPath, prepared.data.token, file, {
        contentType: file.type || "application/octet-stream",
      });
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
      throw new Error(completed.error ?? "Could not register the uploaded recording.");
    }
  }

  async function processLecture(lectureId: string) {
    const response = await fetch(`/api/v1/lectures/${lectureId}/process`, {
      method: "POST",
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "Could not queue processing.");
  }

  if (!selectedLecture) {
    return (
      <main className="notes-workspace">
        <section className="notes-empty-state">
          <BookOpen size={28} />
          <h1>No lectures yet</h1>
          <p>Create a lecture before opening the notes workspace.</p>
          <Link href="/">Back to lectures</Link>
        </section>
      </main>
    );
  }

  const recordingActive = recorderState === "recording";
  const activeRecording =
    recordingActive && activeRecordingId
      ? {
          id: activeRecordingId,
          label: "Live recording",
          elapsedMs,
        }
      : undefined;
  const lectureDurationMs =
    selectedLecture.durationMs ?? selectedLecture.transcriptEndMs ?? undefined;
  const inkLinkContext: InkLinkContext = {
    ...(activeRecording ? { activeRecording } : {}),
    ...(lectureDurationMs !== undefined ? { lectureDurationMs } : {}),
    transcript: contractTranscript,
    onOpenTranscriptSegment: (segmentId) => {
      setSelectedSegmentId(segmentId);
      setZoomMode("detail");
    },
  };

  return (
    <main className="notes-workspace" data-zoom={zoomMode}>
      <header className="notes-header">
        <div>
          <Link className="notes-back-link" href="/">
            <ArrowLeft size={16} />
            Lectures
          </Link>
          <span className="live-kicker">Notes workspace</span>
          <h1>{lectureTitleDisplay(selectedLecture)}</h1>
          <p>
            {selectedCourse
              ? courseDisplayName(selectedCourse)
              : workspaceNameDisplay(data.workspace.name)}
          </p>
        </div>
        <label className="notes-lecture-picker">
          <span>Lecture</span>
          <select
            suppressHydrationWarning
            value={selectedLecture.id}
            onChange={(event) => chooseLecture(event.target.value)}
          >
            {data.lectures.map((lecture) => (
              <option key={lecture.id} value={lecture.id}>
                {lectureTitleDisplay(lecture)}
              </option>
            ))}
          </select>
        </label>
      </header>

      <section className="notes-command-strip" aria-label="Notebook controls">
        <div className="semantic-zoom-controls" aria-label="Semantic zoom">
          {zoomModes.map((mode) => (
            <button
              aria-pressed={zoomMode === mode.value}
              className={zoomMode === mode.value ? "active" : ""}
              key={mode.value}
              type="button"
              onClick={() => setZoomMode(mode.value)}
            >
              {mode.icon}
              <span>
                <strong>{mode.label}</strong>
                <small>{mode.description}</small>
              </span>
            </button>
          ))}
        </div>

        <RecorderControls
          autoProcess={autoProcess}
          elapsedMs={elapsedMs}
          message={recorderMessage}
          onPause={pauseRecording}
          onResume={resumeRecording}
          onStart={() => void startRecording()}
          onStop={stopRecording}
          recorderState={recorderState}
          setAutoProcess={setAutoProcess}
        />
      </section>

      <section className="notes-stage">
        <aside className="notes-map-panel" aria-label="Lecture map">
          <div className="notes-panel-heading">
            <Map size={17} />
            <div>
              <strong>Lecture map</strong>
              <span>{data.lectures.length} lectures</span>
            </div>
          </div>
          <div className="notes-mini-lecture-list">
            {data.lectures.map((lecture) => (
              <button
                className={lecture.id === selectedLecture.id ? "active" : ""}
                key={lecture.id}
                type="button"
                onClick={() => chooseLecture(lecture.id)}
              >
                <span className={`live-status live-status-${lecture.status}`}>
                  {statusDisplay(lecture.status)}
                </span>
                <strong>{lectureTitleDisplay(lecture)}</strong>
                <small>
                  {lecture.transcriptSegmentCount
                    ? `${lecture.transcriptSegmentCount} segments · ${formatTimestamp(
                        lecture.transcriptEndMs ?? 0,
                      )}`
                    : "No transcript yet"}
                </small>
              </button>
            ))}
          </div>
        </aside>

        <section className="notes-page-panel" aria-label="Writing surface">
          <InkNotebook
            className="notes-ink-surface"
            storageKey={`live:${data.workspace.id}:${selectedLecture.id}:ink`}
            title="Notebook page"
            description="Write naturally with a stylus. Strokes are saved locally and linked to lecture time, transcript context, and active recording timestamps."
            linkContext={inkLinkContext}
          />
        </section>

        <aside className="notes-evidence-panel" aria-label="Notebook context">
          <SemanticContextPanel
            elapsedMs={elapsedMs}
            lecture={selectedLecture}
            nearbySegments={nearbySegments}
            recorderState={recorderState}
            selectedSegment={selectedSegment}
            zoomMode={zoomMode}
            onSelectSegment={(segmentId) => {
              setSelectedSegmentId(segmentId);
              setZoomMode("detail");
            }}
          />
        </aside>
      </section>
    </main>
  );
}

function RecorderControls({
  autoProcess,
  elapsedMs,
  message,
  onPause,
  onResume,
  onStart,
  onStop,
  recorderState,
  setAutoProcess,
}: {
  autoProcess: boolean;
  elapsedMs: number;
  message: string | null;
  onPause: () => void;
  onResume: () => void;
  onStart: () => void;
  onStop: () => void;
  recorderState: RecorderState;
  setAutoProcess: (value: boolean) => void;
}) {
  const recording = recorderState === "recording";
  const paused = recorderState === "paused";
  const busy = recorderState === "requesting" || recorderState === "uploading";
  const statusLabel =
    recorderState === "idle"
      ? "Ready"
      : recorderState === "requesting"
        ? "Requesting mic"
        : recorderState === "recording"
          ? "Recording"
          : recorderState === "paused"
            ? "Paused"
            : recorderState === "uploading"
              ? "Uploading"
              : recorderState === "uploaded"
                ? "Uploaded"
                : "Needs attention";

  return (
    <div className={`notes-recorder notes-recorder-${recorderState}`}>
      <div className="notes-recorder-status">
        <Radio size={17} />
        <span>{statusLabel}</span>
        <strong>{formatTimestamp(elapsedMs)}</strong>
      </div>

      <div className="notes-recorder-actions">
        {!recording && !paused ? (
          <button type="button" onClick={onStart} disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <Mic size={16} />}
            Start recording
          </button>
        ) : null}
        {recording ? (
          <button type="button" onClick={onPause}>
            <Pause size={16} />
            Pause
          </button>
        ) : null}
        {paused ? (
          <button type="button" onClick={onResume}>
            <Play size={16} />
            Resume
          </button>
        ) : null}
        {recording || paused ? (
          <button className="danger" type="button" onClick={onStop}>
            <Square size={15} />
            Stop and upload
          </button>
        ) : null}
      </div>

      <label className="notes-auto-process">
        <input
          checked={autoProcess}
          suppressHydrationWarning
          type="checkbox"
          onChange={(event) => setAutoProcess(event.target.checked)}
        />
        Queue transcript after upload
      </label>

      {message ? <p aria-live="polite">{message}</p> : null}
    </div>
  );
}

function SemanticContextPanel({
  elapsedMs,
  lecture,
  nearbySegments,
  onSelectSegment,
  recorderState,
  selectedSegment,
  zoomMode,
}: {
  elapsedMs: number;
  lecture: LiveLecture;
  nearbySegments: LiveTranscriptSegment[];
  onSelectSegment: (segmentId: string) => void;
  recorderState: RecorderState;
  selectedSegment: LiveTranscriptSegment | null;
  zoomMode: ZoomMode;
}) {
  if (zoomMode === "overview") {
    return (
      <div className="notes-context-card">
        <div className="notes-panel-heading">
          <BookOpen size={17} />
          <div>
            <strong>Lecture overview</strong>
            <span>{statusDisplay(lecture.status)}</span>
          </div>
        </div>
        <div className="notes-context-grid">
          <Metric icon={<Clock3 size={16} />} label="Duration" value={formatDuration(lecture.durationMs ?? lecture.transcriptEndMs ?? 0)} />
          <Metric icon={<FileText size={16} />} label="Transcript" value={`${lecture.transcriptSegmentCount} segments`} />
          <Metric icon={<FileAudio size={16} />} label="Source" value={lecture.sourceAsset ? "Attached" : "Missing"} />
          <Metric icon={<CheckCircle2 size={16} />} label="Coverage" value={lecture.transcriptEndMs ? formatTimestamp(lecture.transcriptEndMs) : "None"} />
        </div>
        <p>
          Overview mode keeps the page compact and shows the structure around the lecture.
        </p>
      </div>
    );
  }

  if (zoomMode === "write") {
    return (
      <div className="notes-context-card">
        <div className="notes-panel-heading">
          <PenLine size={17} />
          <div>
            <strong>Writing mode</strong>
            <span>{recorderState === "recording" ? "Audio anchors active" : "Ink only"}</span>
          </div>
        </div>
        <p>
          Keep this mode open during class. If recording is active, new strokes receive the
          current recording timestamp.
        </p>
        <div className="notes-current-time">
          <span>Current capture time</span>
          <strong>{formatTimestamp(elapsedMs)}</strong>
        </div>
      </div>
    );
  }

  return (
    <div className="notes-context-card">
      <div className="notes-panel-heading">
        <Search size={17} />
        <div>
          <strong>Evidence detail</strong>
          <span>{nearbySegments.length} nearby segments</span>
        </div>
      </div>
      {selectedSegment ? (
        <article className="notes-selected-segment">
          <span>{formatTimestamp(selectedSegment.startMs)}</span>
          <strong>{selectedSegment.label}</strong>
          <p>{selectedSegment.text}</p>
        </article>
      ) : null}
      <div className="notes-segment-list">
        {nearbySegments.length ? (
          nearbySegments.map((segment) => (
            <button
              className={selectedSegment?.id === segment.id ? "active" : ""}
              key={segment.id}
              type="button"
              onClick={() => onSelectSegment(segment.id)}
            >
              <span>{formatTimestamp(segment.startMs)}</span>
              <strong>{segment.label}</strong>
              <small>{segment.text}</small>
            </button>
          ))
        ) : (
          <p>No transcript segments available for this lecture yet.</p>
        )}
      </div>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="notes-context-metric">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function toContractTranscriptSegment(segment: LiveTranscriptSegment): TranscriptSegment {
  return {
    id: segment.id,
    lectureId: segment.lectureId,
    speakerId: `${segment.lectureId}:${segment.label}`,
    speakerLabel: segment.label,
    speakerRole: speakerRoles.has(segment.role as SpeakerRole)
      ? (segment.role as SpeakerRole)
      : "unknown",
    turnKind: turnKinds.has(segment.turnKind as TurnKind)
      ? (segment.turnKind as TurnKind)
      : "uncertain",
    startMs: segment.startMs,
    endMs: segment.endMs,
    evidenceText: segment.evidenceText,
    correctedText: segment.text,
    focusedText: segment.focusedText,
    confidence: segment.confidence,
    speakerConfidence: segment.confidence,
    overlapped: false,
    collapsedInFocusedView: segment.collapsedInFocusedView,
    revisions: [],
    reconstruction: null,
    evidence: [],
  };
}

async function digestFile(file: File) {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "Secure browser crypto is required before uploads can be signed. Use localhost or HTTPS.",
    );
  }
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function preferredAudioMimeType() {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? "";
}

function extensionForMimeType(mimeType: string) {
  if (mimeType.includes("mp4")) return "m4a";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("wav")) return "wav";
  return "webm";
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
