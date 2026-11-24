"use client";

import type {
  AudioClipManifest,
  Course,
  EvidenceReference,
  InkPage,
  LectureSummary,
  MasteryState,
  NoteDocument,
  SemanticZoomLevel,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import {
  AudioLines,
  BookOpen,
  Brain,
  Check,
  Columns2,
  FileText,
  FileUp,
  FolderPlus,
  GraduationCap,
  Loader2,
  Mic,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Pencil,
  PenTool,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ConceptGraphView } from "@/components/concept-graph-view";
import { GroundedQueryPanel } from "@/components/grounded-query-panel";
import { InkNotebook } from "@/components/ink-notebook";
import { SemanticNotesView } from "@/components/semantic-notes-view";
import { StudyPanel } from "@/components/study-panel";
import { TranscriptInspector } from "@/components/transcript-inspector";
import type { LectureDetailBundle, WorkspaceBootstrapData } from "@/lib/repository";

export type WorkspaceViewMode =
  | "split_notes"
  | "split_transcript"
  | "notes"
  | "ink"
  | "transcript"
  | "graph"
  | "study";

type WorkspaceShellProps = {
  initialData: WorkspaceBootstrapData;
};

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

const ZOOM_OPTIONS: Array<{ value: SemanticZoomLevel; label: string }> = [
  { value: "summary", label: "Summary" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep Evidence" },
];

function subscribeMobileViewport(onStoreChange: () => void) {
  const mql = window.matchMedia("(max-width: 900px)");
  mql.addEventListener("change", onStoreChange);
  return () => mql.removeEventListener("change", onStoreChange);
}

function getMobileViewportSnapshot() {
  return window.matchMedia("(max-width: 900px)").matches;
}

function getServerMobileViewportSnapshot() {
  return false;
}

export function WorkspaceShell({ initialData }: WorkspaceShellProps) {
  const [courses, setCourses] = useState<Course[]>(initialData.courses);
  const [lectures, setLectures] = useState<LectureSummary[]>(initialData.lectures);
  const [activeCourseId, setActiveCourseId] = useState<string>(initialData.activeCourseId);
  const [activeLectureId, setActiveLectureId] = useState<string | null>(
    initialData.activeLectureId,
  );
  const [bundle, setBundle] = useState<LectureDetailBundle | null>(
    initialData.activeLectureDetail,
  );

  const isMobileViewport = useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportSnapshot,
    getServerMobileViewportSnapshot,
  );
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);
  const sidebarOpen = sidebarOverride ?? !isMobileViewport;
  const setSidebarOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setSidebarOverride((prev) =>
        typeof next === "function" ? next(prev ?? !isMobileViewport) : next,
      );
    },
    [isMobileViewport],
  );
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>("split_notes");
  const [zoomLevel, setZoomLevel] = useState<SemanticZoomLevel>("standard");
  const [queryOpen, setQueryOpen] = useState(false);

  const [loadingLecture, setLoadingLecture] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "success" | "error";
    text: string;
  } | null>(null);

  // Course & lecture creation UI state
  const [showNewCourse, setShowNewCourse] = useState(false);
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseTerm, setNewCourseTerm] = useState("Fall 2026");

  const [showNewLecture, setShowNewLecture] = useState(false);
  const [newLectureTitle, setNewLectureTitle] = useState("");
  const [newLectureTranscript, setNewLectureTranscript] = useState("");

  // Lecture header editing & source input drawer
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(bundle?.lecture.title ?? "");
  const [showSourceDrawer, setShowSourceDrawer] = useState(false);
  const [transcriptDraft, setTranscriptDraft] = useState(
    bundle?.lecture.rawTranscriptInput ?? "",
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Cross-panel focus highlights
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);

  // Audio playback & live microphone recording state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [audioDurationMs, setAudioDurationMs] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [activeClip, setActiveClip] = useState<AudioClipManifest | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);

  const courseLectures = useMemo(
    () => lectures.filter((l) => l.courseId === activeCourseId),
    [lectures, activeCourseId],
  );

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === activeCourseId) ?? courses[0] ?? null,
    [courses, activeCourseId],
  );

  const [nowMs, setNowMs] = useState<number | null>(null);

  const dueCount = useMemo(() => {
    if (!bundle) return initialData.dueStudyCount;
    if (nowMs === null) {
      return (
        bundle.mastery.filter((m) => m.mastery < 0.7 || !m.lastReviewedAt).length ||
        initialData.dueStudyCount
      );
    }
    return bundle.mastery.filter((m) => {
      if (m.mastery < 0.7) return true;
      return m.dueAt ? Date.parse(m.dueAt) <= nowMs : false;
    }).length;
  }, [bundle, initialData.dueStudyCount, nowMs]);

  const effectiveDurationMs = useMemo(() => {
    if (audioDurationMs > 0) return audioDurationMs;
    if (bundle?.lecture.durationMs && bundle.lecture.durationMs > 0) {
      return bundle.lecture.durationMs;
    }
    const maxSeg =
      bundle?.transcript.reduce((max, s) => Math.max(max, s.endMs), 0) ?? 0;
    return maxSeg > 0 ? maxSeg : 60_000;
  }, [audioDurationMs, bundle]);

  const timelineMarkers = useMemo(() => {
    if (!bundle || effectiveDurationMs <= 0) return [];
    const markers: Array<{
      id: string;
      kind: "reconstruction" | "clip" | "ink";
      positionPct: number;
      timeMs: number;
      label: string;
    }> = [];

    for (const seg of bundle.transcript) {
      if (seg.reconstruction) {
        markers.push({
          id: `rec-${seg.id}`,
          kind: "reconstruction",
          positionPct: Math.min(99.5, Math.max(0.5, (seg.startMs / effectiveDurationMs) * 100)),
          timeMs: seg.startMs,
          label: `Reconstructed interval (${formatTimestamp(seg.startMs)})`,
        });
      }
    }

    for (const clip of bundle.clips) {
      markers.push({
        id: `clip-${clip.id}`,
        kind: "clip",
        positionPct: Math.min(99.5, Math.max(0.5, (clip.startMs / effectiveDurationMs) * 100)),
        timeMs: clip.startMs,
        label: `Audio clip (${formatTimestamp(clip.startMs)}–${formatTimestamp(clip.endMs)})`,
      });
    }

    for (const page of bundle.inkPages) {
      for (const stroke of page.strokes) {
        if (typeof stroke.lectureTimestampMs === "number") {
          const strokeTimeMs = stroke.lectureTimestampMs;
          markers.push({
            id: `ink-${stroke.id}`,
            kind: "ink",
            positionPct: Math.min(
              99.5,
              Math.max(0.5, (strokeTimeMs / effectiveDurationMs) * 100),
            ),
            timeMs: strokeTimeMs,
            label: `Handwritten stroke (${formatTimestamp(strokeTimeMs)})`,
          });
        }
      }
    }

    return markers.slice(0, 60);
  }, [bundle, effectiveDurationMs]);

  const syncLectureSummaryFromBundle = useCallback((nextBundle: LectureDetailBundle) => {
    const rec = nextBundle.lecture;
    const summary: LectureSummary = {
      id: rec.id,
      courseId: rec.courseId,
      title: rec.title,
      occurredAt: rec.occurredAt,
      durationMs: rec.durationMs,
      status: rec.status,
      processingProgress: rec.processingProgress,
      professorLabel: rec.professorLabel,
      professorConfidence: rec.professorConfidence,
      topicLabels: rec.topicLabels,
      audioUrl: rec.audioUrl,
      transcriptSegmentCount: nextBundle.transcript.length,
    };
    setLectures((prev) => {
      const exists = prev.some((item) => item.id === summary.id);
      if (!exists) return [summary, ...prev];
      return prev.map((item) => (item.id === summary.id ? summary : item));
    });
  }, []);

  const stopClipPlayback = useCallback(() => {
    if (clipAudioRef.current) {
      clipAudioRef.current.pause();
      clipAudioRef.current.removeAttribute("src");
    }
    setActiveClip(null);
  }, []);

  const loadLecture = useCallback(
    async (lectureId: string, pushUrl = true) => {
      stopClipPlayback();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTimeMs(0);
      setAudioDurationMs(0);
      setHighlightedBlockId(null);
      setSelectedSegmentId(null);
      setActiveLectureId(lectureId);
      setLoadingLecture(true);
      if (typeof window !== "undefined" && window.innerWidth < 900) {
        setSidebarOpen(false);
      }

      try {
        const res = await fetch(`/api/v1/lectures/${lectureId}`);
        const json = (await res.json()) as { data?: LectureDetailBundle; error?: string };
        if (!res.ok || !json.data) {
          setStatusNotice({
            tone: "error",
            text: json.error ?? "Could not load lecture.",
          });
          return;
        }
        setBundle(json.data);
        setActiveCourseId(json.data.lecture.courseId);
        setTitleDraft(json.data.lecture.title);
        setTranscriptDraft(json.data.lecture.rawTranscriptInput ?? "");
        syncLectureSummaryFromBundle(json.data);

        if (pushUrl && typeof window !== "undefined") {
          window.history.replaceState(null, "", `/notes/${lectureId}`);
        }
      } catch {
        setStatusNotice({ tone: "error", text: "Network error loading lecture." });
      } finally {
        setLoadingLecture(false);
      }
    },
    [setSidebarOpen, stopClipPlayback, syncLectureSummaryFromBundle],
  );

  // Clean up recording streams on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const seekAudioMs = useCallback(
    (timestampMs: number, autoPlay = true) => {
      const clamped = Math.max(0, timestampMs);
      stopClipPlayback();
      setCurrentTimeMs(clamped);

      const audioEl = audioRef.current;
      if (audioEl && bundle?.lecture.audioUrl) {
        audioEl.currentTime = clamped / 1000;
        if (autoPlay) {
          void audioEl.play().catch(() => {
            // Autoplay blocked or unsupported format in headless env
          });
        }
        return;
      }

      // Fallback if lecture only has sliced clips and no full audio file
      const matchingClip = bundle?.clips.find(
        (c) => clamped >= c.startMs && clamped <= c.endMs && Boolean(c.cloudUrl),
      );
      if (matchingClip?.cloudUrl && clipAudioRef.current && autoPlay) {
        setActiveClip(matchingClip);
        clipAudioRef.current.src = matchingClip.cloudUrl;
        clipAudioRef.current.currentTime = Math.max(0, (clamped - matchingClip.startMs) / 1000);
        void clipAudioRef.current.play().catch(() => {});
      }
    },
    [bundle, stopClipPlayback],
  );

  const handlePlayClip = useCallback((clip: AudioClipManifest) => {
    if (!clip.cloudUrl) return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setActiveClip(clip);
    setCurrentTimeMs(clip.startMs);

    if (clipAudioRef.current) {
      clipAudioRef.current.src = clip.cloudUrl;
      clipAudioRef.current.playbackRate = playbackRate;
      clipAudioRef.current.currentTime = 0;
      void clipAudioRef.current.play().catch(() => {});
    }
  }, [playbackRate]);

  const handleCitationClick = useCallback(
    (citation: EvidenceReference) => {
      if (citation.startMs !== undefined) {
        seekAudioMs(citation.startMs, true);
      }
      if (citation.sourceType === "transcript") {
        setSelectedSegmentId(citation.sourceId);
        if (viewMode === "notes" || viewMode === "graph" || viewMode === "study") {
          setViewMode("split_transcript");
        }
      }
    },
    [seekAudioMs, viewMode],
  );

  const toggleMainPlayback = useCallback(() => {
    stopClipPlayback();
    const audioEl = audioRef.current;
    if (!audioEl || !bundle?.lecture.audioUrl) return;
    if (audioEl.paused) {
      audioEl.playbackRate = playbackRate;
      void audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  }, [bundle?.lecture.audioUrl, playbackRate, stopClipPlayback]);

  const handleChangePlaybackRate = (nextRate: number) => {
    setPlaybackRate(nextRate);
    if (audioRef.current) audioRef.current.playbackRate = nextRate;
    if (clipAudioRef.current) clipAudioRef.current.playbackRate = nextRate;
  };

  async function handleCreateCourse(e: FormEvent) {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;
    try {
      const res = await fetch("/api/v1/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newCourseTitle.trim(),
          code: newCourseCode.trim() || null,
          term: newCourseTerm.trim() || null,
        }),
      });
      const json = (await res.json()) as { data?: Course; error?: string };
      if (!res.ok || !json.data) {
        setStatusNotice({ tone: "error", text: json.error ?? "Failed to create course." });
        return;
      }
      const created = json.data;
      setCourses((prev) => [...prev, created]);
      setActiveCourseId(created.id);
      setNewCourseCode("");
      setNewCourseTitle("");
      setShowNewCourse(false);
      setShowNewLecture(true);
      setStatusNotice({ tone: "success", text: `Created course "${created.title}".` });
    } catch {
      setStatusNotice({ tone: "error", text: "Network error creating course." });
    }
  }

  async function handleProcessLecture(targetLectureId?: string) {
    const id = targetLectureId ?? activeLectureId;
    if (!id) return;
    setIsProcessing(true);
    setStatusNotice({
      tone: "info",
      text: "Running evidence pipeline: speaker attribution, ledgered corrections, notes & study cards…",
    });

    try {
      // Save pending transcript draft if edited
      if (
        id === activeLectureId &&
        bundle &&
        transcriptDraft.trim() !== (bundle.lecture.rawTranscriptInput ?? "").trim()
      ) {
        await fetch(`/api/v1/lectures/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawTranscriptInput: transcriptDraft }),
        });
      }

      const res = await fetch(`/api/v1/lectures/${id}/process`, { method: "POST" });
      const json = (await res.json()) as {
        data?: {
          status: string;
          segmentCount: number;
          clipCount: number;
          conceptCount: number;
          bundle?: LectureDetailBundle | null;
        };
        error?: string;
      };

      if (!res.ok || !json.data) {
        setStatusNotice({
          tone: "error",
          text: json.error ?? "Lecture processing failed. Upload audio or paste transcript text first.",
        });
        return;
      }

      if (json.data.bundle) {
        setBundle(json.data.bundle);
        setTitleDraft(json.data.bundle.lecture.title);
        setTranscriptDraft(json.data.bundle.lecture.rawTranscriptInput ?? "");
        syncLectureSummaryFromBundle(json.data.bundle);
      } else {
        await loadLecture(id, false);
      }

      setShowSourceDrawer(false);
      setStatusNotice({
        tone: "success",
        text: `Processed ${json.data.segmentCount} transcript segments, ${json.data.conceptCount} course concepts, and ${json.data.clipCount} audio clips.`,
      });
    } catch {
      setStatusNotice({ tone: "error", text: "Network error during lecture processing." });
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleCreateLecture(e: FormEvent) {
    e.preventDefault();
    if (!newLectureTitle.trim() || !activeCourseId) return;
    const rawText = newLectureTranscript.trim();

    try {
      const res = await fetch("/api/v1/lectures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: initialData.workspace.id,
          courseId: activeCourseId,
          title: newLectureTitle.trim(),
          rawTranscriptInput: rawText || undefined,
        }),
      });
      const json = (await res.json()) as { data?: LectureSummary; error?: string };
      if (!res.ok || !json.data) {
        setStatusNotice({ tone: "error", text: json.error ?? "Could not create lecture." });
        return;
      }

      const createdSummary = json.data;
      setLectures((prev) => [createdSummary, ...prev]);
      setNewLectureTitle("");
      setNewLectureTranscript("");
      setShowNewLecture(false);

      await loadLecture(createdSummary.id, true);
      if (rawText) {
        await handleProcessLecture(createdSummary.id);
      } else {
        setShowSourceDrawer(true);
        setStatusNotice({
          tone: "info",
          text: "Lecture notebook ready. Start recording mic, upload audio/transcript, or begin writing with your stylus.",
        });
      }
    } catch {
      setStatusNotice({ tone: "error", text: "Network error creating lecture." });
    }
  }

  async function handleSaveTitle() {
    if (!activeLectureId || !titleDraft.trim()) {
      setEditingTitle(false);
      return;
    }
    setEditingTitle(false);
    const nextTitle = titleDraft.trim();
    if (nextTitle === bundle?.lecture.title) return;

    const res = await fetch(`/api/v1/lectures/${activeLectureId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: nextTitle }),
    });
    if (res.ok) {
      setBundle((prev) =>
        prev ? { ...prev, lecture: { ...prev.lecture, title: nextTitle } } : prev,
      );
      setLectures((prev) =>
        prev.map((l) => (l.id === activeLectureId ? { ...l, title: nextTitle } : l)),
      );
    }
  }

  async function handleSaveTranscriptInput() {
    if (!activeLectureId) return;
    const res = await fetch(`/api/v1/lectures/${activeLectureId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawTranscriptInput: transcriptDraft }),
    });
    if (res.ok) {
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              lecture: { ...prev.lecture, rawTranscriptInput: transcriptDraft },
            }
          : prev,
      );
      setStatusNotice({
        tone: "success",
        text: "Saved transcript input. Click Process Lecture to rebuild evidence & notes.",
      });
    }
  }

  async function handleDeleteLecture(lectureId: string) {
    const res = await fetch(`/api/v1/lectures/${lectureId}`, { method: "DELETE" });
    if (!res.ok) return;

    const remaining = lectures.filter((l) => l.id !== lectureId);
    setLectures(remaining);
    setConfirmDeleteId(null);

    if (activeLectureId === lectureId) {
      const nextInCourse =
        remaining.find((l) => l.courseId === activeCourseId) ?? remaining[0] ?? null;
      if (nextInCourse) {
        await loadLecture(nextInCourse.id, true);
      } else {
        setActiveLectureId(null);
        setBundle(null);
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", "/");
        }
      }
    }
  }

  async function uploadFilesToActiveLecture(files: File[], autoProcessAfter = false) {
    if (!activeLectureId || files.length === 0) return;
    setIsUploading(true);
    setStatusNotice({
      tone: "info",
      text: `Uploading ${files.length} source ${files.length === 1 ? "file" : "files"}…`,
    });

    try {
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`/api/v1/lectures/${activeLectureId}/uploads`, {
          method: "POST",
          body: form,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? `Upload failed for ${file.name}`);
        }
      }

      await loadLecture(activeLectureId, false);
      if (autoProcessAfter) {
        await handleProcessLecture(activeLectureId);
      } else {
        setStatusNotice({
          tone: "success",
          text: `Uploaded ${files.map((f) => f.name).join(", ")}. Click Process Lecture to extract transcript, notes & clips.`,
        });
      }
    } catch (err) {
      setStatusNotice({
        tone: "error",
        text: err instanceof Error ? err.message : "File upload failed.",
      });
    } finally {
      setIsUploading(false);
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (fileList.length > 0) {
      void uploadFilesToActiveLecture(fileList, false);
    }
  }

  async function startMicrophoneRecording() {
    if (!activeLectureId) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatusNotice({
        tone: "error",
        text: "Microphone recording is not supported in this browser context.",
      });
      return;
    }

    try {
      stopClipPlayback();
      audioRef.current?.pause();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const supportedMime =
        preferredTypes.find(
          (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t),
        ) ?? "";

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        const mime = recorder.mimeType || "audio/webm";
        const ext = mime.includes("ogg")
          ? "ogg"
          : mime.includes("mp4")
            ? "m4a"
            : "webm";
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        if (blob.size > 0) {
          const recordedFile = new File(
            [blob],
            `lecture-recording-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`,
            { type: mime },
          );
          void uploadFilesToActiveLecture([recordedFile], true);
        }
      };

      mediaRecorderRef.current = recorder;
      recordStartPerfRef.current = performance.now();
      setRecordingMs(0);
      setCurrentTimeMs(0);
      setIsRecording(true);
      recorder.start(500);

      recordTimerRef.current = setInterval(() => {
        const elapsed = Math.round(performance.now() - recordStartPerfRef.current);
        setRecordingMs(elapsed);
        setCurrentTimeMs(elapsed);
      }, 200);

      setStatusNotice({
        tone: "info",
        text: "Recording live lecture audio — stylus strokes drawn right now are automatically timestamped to the recording.",
      });
    } catch {
      setStatusNotice({
        tone: "error",
        text: "Microphone permission was denied or no audio input device is available.",
      });
    }
  }

  function stopMicrophoneRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  const handleCourseSelect = (courseId: string) => {
    setActiveCourseId(courseId);
    const firstLecture = lectures.find((l) => l.courseId === courseId);
    if (firstLecture && firstLecture.id !== activeLectureId) {
      void loadLecture(firstLecture.id, true);
    }
  };

  const handleMasteryUpdated = useCallback((updated: MasteryState[]) => {
    setNowMs(Date.now());
    setBundle((prev) => {
      if (!prev) return prev;
      const map = new Map(prev.mastery.map((m) => [m.conceptId, m]));
      for (const item of updated) {
        map.set(item.conceptId, item);
      }
      return {
        ...prev,
        mastery: Array.from(map.values()),
      };
    });
  }, []);

  const handleInkPagesChange = useCallback((pages: InkPage[]) => {
    setBundle((prev) => (prev ? { ...prev, inkPages: pages } : prev));
  }, []);

  const handleNotesSaved = useCallback((updatedNotes: NoteDocument) => {
    setBundle((prev) => (prev ? { ...prev, notes: updatedNotes } : prev));
  }, []);

  const handleClipCreated = useCallback((clip: AudioClipManifest) => {
    setBundle((prev) =>
      prev ? { ...prev, clips: [...prev.clips, clip] } : prev,
    );
  }, []);

  const showZoomControl = viewMode === "split_notes" || viewMode === "notes";

  return (
    <div className={`nb-shell ${sidebarOpen ? "" : "is-sidebar-collapsed"}`}>
      {/* Hidden audio elements */}
      <audio
        ref={audioRef}
        src={bundle?.lecture.audioUrl ?? undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) {
            setAudioDurationMs(Math.round(dur * 1000));
          }
        }}
        onTimeUpdate={(e) => {
          if (!isRecording) {
            setCurrentTimeMs(Math.round(e.currentTarget.currentTime * 1000));
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      />
      <audio
        ref={clipAudioRef}
        preload="none"
        onTimeUpdate={(e) => {
          if (activeClip) {
            setCurrentTimeMs(
              activeClip.startMs + Math.round(e.currentTarget.currentTime * 1000),
            );
          }
        }}
        onEnded={() => setActiveClip(null)}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,video/*,.vtt,.srt,.txt,.md"
        className="sr-only"
        onChange={handleFileInputChange}
      />

      {/* Left Course & Lecture Sidebar */}
      {sidebarOpen && (
        <button
          type="button"
          className="nb-sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {sidebarOpen && (
        <aside className="nb-sidebar" aria-label="Courses and lectures">
          <div className="nb-brand-row">
            <div className="nb-brand">
              <span className="nb-brand-mark" aria-hidden="true">
                <BookOpen size={16} />
              </span>
              <div>
                <div className="nb-brand-title">Note KB</div>
                <div className="nb-brand-sub">
                  {initialData.mode === "supabase" ? "Cloud Workspace" : "Local Notebook"}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSidebarOpen(false)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose size={16} />
            </button>
          </div>

          {/* Course Switcher */}
          <div className="sidebar-section">
            <div className="sidebar-section-head">
              <span className="sidebar-label">Courses</span>
              <button
                type="button"
                className="text-action-btn"
                onClick={() => setShowNewCourse((v) => !v)}
              >
                <FolderPlus size={13} />
                <span>New</span>
              </button>
            </div>

            <div className="course-pill-list" role="tablist" aria-label="Courses">
              {courses.map((course) => {
                const isSelected = course.id === activeCourseId;
                return (
                  <button
                    key={course.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`course-pill ${isSelected ? "is-active" : ""}`}
                    onClick={() => handleCourseSelect(course.id)}
                  >
                    <span className="course-code">{course.code || "COURSE"}</span>
                    <span className="course-name">{course.title}</span>
                  </button>
                );
              })}
            </div>

            {showNewCourse && (
              <form className="sidebar-inline-form" onSubmit={handleCreateCourse}>
                <div className="form-row-2">
                  <input
                    type="text"
                    placeholder="Code (e.g. PHYS 201)"
                    value={newCourseCode}
                    onChange={(e) => setNewCourseCode(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Term"
                    value={newCourseTerm}
                    onChange={(e) => setNewCourseTerm(e.target.value)}
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Course title (e.g. Electromagnetism)"
                  value={newCourseTitle}
                  onChange={(e) => setNewCourseTitle(e.target.value)}
                />
                <div className="sidebar-form-actions">
                  <button type="submit" className="btn-primary btn-xs">
                    Create Course
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    onClick={() => setShowNewCourse(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Lectures in Active Course */}
          <div className="sidebar-section sidebar-lectures-section">
            <div className="sidebar-section-head">
              <span className="sidebar-label">
                Lectures ({courseLectures.length})
              </span>
              <button
                type="button"
                className="text-action-btn"
                onClick={() => setShowNewLecture((v) => !v)}
              >
                <Plus size={13} />
                <span>New Lecture</span>
              </button>
            </div>

            {showNewLecture && (
              <form className="sidebar-inline-form" onSubmit={handleCreateLecture}>
                <input
                  type="text"
                  required
                  placeholder="Lecture title (e.g. Lec 4 — Backpropagation)"
                  value={newLectureTitle}
                  onChange={(e) => setNewLectureTitle(e.target.value)}
                />
                <textarea
                  rows={4}
                  placeholder="Optional: paste VTT/SRT/[00:12] transcript or raw lecture notes to process immediately…"
                  value={newLectureTranscript}
                  onChange={(e) => setNewLectureTranscript(e.target.value)}
                />
                <div className="sidebar-form-actions">
                  <button type="submit" className="btn-primary btn-xs">
                    Create Notebook
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    onClick={() => setShowNewLecture(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="lecture-nav-list">
              {courseLectures.length === 0 ? (
                <p className="sidebar-empty-hint">
                  No lectures in this course yet. Create one above to start writing or recording.
                </p>
              ) : (
                courseLectures.map((lec) => {
                  const isCurrent = lec.id === activeLectureId;
                  const confirming = confirmDeleteId === lec.id;
                  return (
                    <div
                      key={lec.id}
                      className={`lecture-nav-card ${isCurrent ? "is-active" : ""}`}
                    >
                      <button
                        type="button"
                        className="lecture-nav-select"
                        onClick={() => void loadLecture(lec.id, true)}
                      >
                        <span className="lecture-nav-title">{lec.title}</span>
                        <span className="lecture-nav-meta">
                          <span className={`status-dot status-${lec.status}`} />
                          <span>{lec.status}</span>
                          {lec.durationMs ? (
                            <span>· {formatTimestamp(lec.durationMs)}</span>
                          ) : null}
                          {lec.transcriptSegmentCount ? (
                            <span>· {lec.transcriptSegmentCount} turns</span>
                          ) : null}
                        </span>
                      </button>

                      {confirming ? (
                        <div className="lecture-delete-confirm">
                          <button
                            type="button"
                            className="btn-danger-xs"
                            onClick={() => void handleDeleteLecture(lec.id)}
                            title="Confirm delete"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-xs"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="lecture-delete-btn"
                          onClick={() => setConfirmDeleteId(lec.id)}
                          title="Delete lecture"
                          aria-label={`Delete ${lec.title}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Spaced-Repetition Due Footer */}
          <div className="sidebar-footer">
            <button
              type="button"
              className={`study-due-card ${viewMode === "study" ? "is-active" : ""}`}
              onClick={() => setViewMode("study")}
            >
              <GraduationCap size={18} />
              <div className="study-due-copy">
                <strong>Study &amp; Mastery</strong>
                <span>
                  {dueCount > 0
                    ? `${dueCount} ${dueCount === 1 ? "concept needs" : "concepts need"} review`
                    : "All course concepts up to date"}
                </span>
              </div>
              {dueCount > 0 && <span className="due-count-pill">{dueCount}</span>}
            </button>
          </div>
        </aside>
      )}

      {/* Main Workspace Column */}
      <div className="nb-main">
        {/* Top Lecture Header & Synchronized Audio/Capture Bar */}
        <header className="nb-header">
          <div className="nb-header-top">
            <div className="nb-title-group">
              {!sidebarOpen && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSidebarOpen(true)}
                  title="Open sidebar"
                  aria-label="Open sidebar"
                >
                  <PanelLeftOpen size={17} />
                </button>
              )}

              {activeCourse && (
                <span className="header-course-badge">
                  {activeCourse.code || activeCourse.title}
                </span>
              )}

              {bundle ? (
                editingTitle ? (
                  <div className="title-edit-inline">
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleSaveTitle();
                        if (e.key === "Escape") {
                          setTitleDraft(bundle.lecture.title);
                          setEditingTitle(false);
                        }
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void handleSaveTitle()}
                      aria-label="Save title"
                    >
                      <Check size={15} />
                    </button>
                  </div>
                ) : (
                  <div className="title-display-inline">
                    <h1>{bundle.lecture.title}</h1>
                    <button
                      type="button"
                      className="icon-btn-subtle"
                      onClick={() => {
                        setTitleDraft(bundle.lecture.title);
                        setEditingTitle(true);
                      }}
                      title="Rename lecture"
                      aria-label="Rename lecture"
                    >
                      <Pencil size={13} />
                    </button>
                  </div>
                )
              ) : (
                <h1>Select or create a lecture</h1>
              )}

              {bundle?.lecture.professorConfidence ? (
                <span
                  className="epistemic-pill"
                  title="Inferred instructor attribution confidence"
                >
                  Instructor {Math.round(bundle.lecture.professorConfidence * 100)}%
                </span>
              ) : null}
            </div>

            {/* Capture, Upload, Source & Process Actions */}
            {bundle && (
              <div className="nb-capture-actions">
                {isRecording ? (
                  <button
                    type="button"
                    className="btn-record is-recording"
                    onClick={stopMicrophoneRecording}
                  >
                    <Square size={13} />
                    <span>Stop &amp; Process ({formatTimestamp(recordingMs)})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-record"
                    onClick={() => void startMicrophoneRecording()}
                    disabled={isProcessing || isUploading}
                    title="Record live lecture audio while taking timestamped stylus notes"
                  >
                    <Mic size={14} />
                    <span>Record Mic</span>
                  </button>
                )}

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading || isProcessing}
                  title="Upload lecture audio (.opus, .mp3, .wav, .webm, .m4a) or transcript (.vtt, .srt, .txt)"
                >
                  {isUploading ? <Loader2 size={14} className="spin" /> : <FileUp size={14} />}
                  <span>Upload Audio / VTT</span>
                </button>

                <button
                  type="button"
                  className={`btn-secondary ${showSourceDrawer ? "is-active" : ""}`}
                  onClick={() => setShowSourceDrawer((v) => !v)}
                >
                  <FileText size={14} />
                  <span>Source Text</span>
                </button>

                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleProcessLecture()}
                  disabled={isProcessing || isRecording}
                >
                  {isProcessing ? (
                    <Loader2 size={14} className="spin" />
                  ) : bundle.lecture.status === "ready" ? (
                    <RefreshCw size={14} />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  <span>
                    {isProcessing
                      ? "Processing…"
                      : bundle.lecture.status === "ready"
                        ? "Reprocess"
                        : "Process Lecture"}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Synchronized Audio Timeline Bar */}
          {bundle && (
            <div className="nb-audio-bar">
              <button
                type="button"
                className="audio-play-btn"
                onClick={toggleMainPlayback}
                disabled={!bundle.lecture.audioUrl || isRecording}
                title={
                  bundle.lecture.audioUrl
                    ? isPlaying
                      ? "Pause lecture audio"
                      : "Play lecture audio"
                    : "Upload or record audio to enable full playback"
                }
                aria-label={isPlaying ? "Pause lecture audio" : "Play lecture audio"}
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>

              <span className="audio-time-readout">
                {formatTimestamp(currentTimeMs)} / {formatTimestamp(effectiveDurationMs)}
              </span>

              <div className="audio-timeline-wrap">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1000, effectiveDurationMs)}
                  step={100}
                  value={Math.min(currentTimeMs, Math.max(1000, effectiveDurationMs))}
                  onChange={(e) => seekAudioMs(Number(e.target.value), false)}
                  className="audio-scrubber"
                  aria-label="Lecture audio timeline"
                />
                <div className="timeline-markers-layer" aria-hidden="true">
                  {timelineMarkers.map((marker) => (
                    <span
                      key={marker.id}
                      className={`timeline-tick tick-${marker.kind}`}
                      style={{ left: `${marker.positionPct}%` }}
                      title={marker.label}
                    />
                  ))}
                </div>
              </div>

              {activeClip && (
                <div className="active-clip-badge">
                  <Volume2 size={13} />
                  <span>
                    Clip {formatTimestamp(activeClip.startMs)}–
                    {formatTimestamp(activeClip.endMs)}
                  </span>
                  <button
                    type="button"
                    onClick={stopClipPlayback}
                    aria-label="Stop clip preview"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              <div className="playback-rate-group" aria-label="Playback speed">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={`rate-btn ${playbackRate === rate ? "is-active" : ""}`}
                    onClick={() => handleChangePlaybackRate(rate)}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Expandable Source Assets & Raw Transcript Drawer */}
          {bundle && showSourceDrawer && (
            <div className="source-drawer">
              <div className="source-drawer-head">
                <div>
                  <strong>Lecture Source Material &amp; Transcript Input</strong>
                  <p>
                    Attach audio/video files or paste WebVTT, SRT, timestamped turns (
                    <code>[00:15] Prof: …</code>), or raw notes. Raw ASR evidence and AI
                    reconstructions remain strictly separated.
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowSourceDrawer(false)}
                  aria-label="Close source drawer"
                >
                  <X size={15} />
                </button>
              </div>

              {bundle.lecture.sourceAssets.length > 0 && (
                <div className="source-asset-chips">
                  {bundle.lecture.sourceAssets.map((asset) => (
                    <span key={asset.id} className="source-asset-chip">
                      <AudioLines size={13} />
                      <span>{asset.fileName}</span>
                      <small>{Math.max(1, Math.round(asset.byteSize / 1024))} KB</small>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                rows={5}
                value={transcriptDraft}
                onChange={(e) => setTranscriptDraft(e.target.value)}
                placeholder="Paste WebVTT, SRT, timestamped transcript ([00:12] Instructor: ...), or lecture text here…"
              />

              <div className="source-drawer-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void handleSaveTranscriptInput()}
                >
                  Save Draft Text
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleProcessLecture()}
                  disabled={isProcessing}
                >
                  <Sparkles size={14} />
                  <span>Save &amp; Process Lecture</span>
                </button>
              </div>
            </div>
          )}

          {/* Workspace View Mode & Semantic Zoom Toolbar */}
          {bundle && (
            <div className="nb-toolbar">
              <nav className="view-mode-tabs" aria-label="Workspace layout">
                <button
                  type="button"
                  className={`view-tab ${viewMode === "split_notes" ? "is-active" : ""}`}
                  onClick={() => setViewMode("split_notes")}
                >
                  <Columns2 size={14} />
                  <span>Ink + Notes</span>
                </button>
                <button
                  type="button"
                  className={`view-tab ${viewMode === "split_transcript" ? "is-active" : ""}`}
                  onClick={() => setViewMode("split_transcript")}
                >
                  <AudioLines size={14} />
                  <span>Ink + Transcript</span>
                </button>
                <button
                  type="button"
                  className={`view-tab ${viewMode === "notes" ? "is-active" : ""}`}
                  onClick={() => setViewMode("notes")}
                >
                  <BookOpen size={14} />
                  <span>Semantic Notes</span>
                </button>
                <button
                  type="button"
                  className={`view-tab ${viewMode === "ink" ? "is-active" : ""}`}
                  onClick={() => setViewMode("ink")}
                >
                  <PenTool size={14} />
                  <span>Ink Notebook</span>
                </button>
                <button
                  type="button"
                  className={`view-tab ${viewMode === "transcript" ? "is-active" : ""}`}
                  onClick={() => setViewMode("transcript")}
                >
                  <FileText size={14} />
                  <span>Transcript ({bundle.transcript.length})</span>
                </button>
                <button
                  type="button"
                  className={`view-tab ${viewMode === "graph" ? "is-active" : ""}`}
                  onClick={() => setViewMode("graph")}
                >
                  <Network size={14} />
                  <span>Concept Graph ({bundle.concepts.length})</span>
                </button>
                <button
                  type="button"
                  className={`view-tab ${viewMode === "study" ? "is-active" : ""}`}
                  onClick={() => setViewMode("study")}
                >
                  <Brain size={14} />
                  <span>Study &amp; Mastery</span>
                  {dueCount > 0 && <span className="tab-badge">{dueCount}</span>}
                </button>
              </nav>

              <div className="toolbar-right-controls">
                {showZoomControl && (
                  <div className="zoom-segmented" role="group" aria-label="Semantic zoom">
                    <span className="zoom-label">Detail:</span>
                    {ZOOM_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`zoom-seg-btn ${zoomLevel === opt.value ? "is-active" : ""}`}
                        onClick={() => setZoomLevel(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  className={`btn-query-toggle ${queryOpen ? "is-active" : ""}`}
                  onClick={() => setQueryOpen((v) => !v)}
                >
                  <Search size={14} />
                  <span>Ask &amp; Cite</span>
                </button>
              </div>
            </div>
          )}

          {/* Ephemeral Status Banner */}
          {statusNotice && (
            <div className={`status-banner tone-${statusNotice.tone}`} role="status">
              <span>{statusNotice.text}</span>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </header>

        {/* Active Workspace Stage + Optional Grounded Query Drawer */}
        <div className={`nb-stage-shell ${queryOpen ? "has-query-drawer" : ""}`}>
          <main className="nb-stage">
            {loadingLecture ? (
              <div className="empty-panel-state">
                <Loader2 size={26} className="spin" />
                <h3>Loading lecture workspace…</h3>
              </div>
            ) : !bundle ? (
              <div className="empty-panel-state">
                <BookOpen size={30} />
                <h3>Create or select a lecture notebook</h3>
                <p>
                  Choose a course in the left sidebar and click <strong>New Lecture</strong> to
                  record audio, upload media, or write stylus notes.
                </p>
              </div>
            ) : viewMode === "split_notes" ? (
              <div className="nb-split-grid">
                <div className="nb-pane">
                  <InkNotebook
                    key={bundle.lecture.id}
                    lectureId={bundle.lecture.id}
                    workspaceId={bundle.lecture.workspaceId}
                    initialPages={bundle.inkPages}
                    onPagesChange={handleInkPagesChange}
                    linkContext={{
                      lectureDurationMs: effectiveDurationMs,
                      currentTimeMs,
                      isAudioActive: isPlaying || isRecording || currentTimeMs > 0,
                      notes: bundle.notes,
                      transcript: bundle.transcript,
                      clips: bundle.clips,
                      onSeekAudioMs: (ms) => seekAudioMs(ms, true),
                      onOpenNoteBlock: (blockId) => setHighlightedBlockId(blockId),
                      onOpenTranscriptSegment: (segId) => {
                        setSelectedSegmentId(segId);
                        setViewMode("split_transcript");
                      },
                      onPlayClip: handlePlayClip,
                    }}
                  />
                </div>
                <div className="nb-pane">
                  <SemanticNotesView
                    lectureId={bundle.lecture.id}
                    notes={bundle.notes}
                    clips={bundle.clips}
                    zoomLevel={zoomLevel}
                    currentTimeMs={currentTimeMs}
                    highlightedBlockId={highlightedBlockId}
                    onCitationClick={handleCitationClick}
                    onPlayClip={handlePlayClip}
                    onNotesSaved={handleNotesSaved}
                    onTriggerProcess={() => void handleProcessLecture()}
                    isProcessing={isProcessing}
                  />
                </div>
              </div>
            ) : viewMode === "split_transcript" ? (
              <div className="nb-split-grid">
                <div className="nb-pane">
                  <InkNotebook
                    key={bundle.lecture.id}
                    lectureId={bundle.lecture.id}
                    workspaceId={bundle.lecture.workspaceId}
                    initialPages={bundle.inkPages}
                    onPagesChange={handleInkPagesChange}
                    linkContext={{
                      lectureDurationMs: effectiveDurationMs,
                      currentTimeMs,
                      isAudioActive: isPlaying || isRecording || currentTimeMs > 0,
                      notes: bundle.notes,
                      transcript: bundle.transcript,
                      clips: bundle.clips,
                      onSeekAudioMs: (ms) => seekAudioMs(ms, true),
                      onOpenNoteBlock: (blockId) => {
                        setHighlightedBlockId(blockId);
                        setViewMode("split_notes");
                      },
                      onOpenTranscriptSegment: (segId) => setSelectedSegmentId(segId),
                      onPlayClip: handlePlayClip,
                    }}
                  />
                </div>
                <div className="nb-pane">
                  <TranscriptInspector
                    lectureId={bundle.lecture.id}
                    segments={bundle.transcript}
                    clips={bundle.clips}
                    currentTimeMs={currentTimeMs}
                    selectedSegmentId={selectedSegmentId}
                    onSelectSegment={(seg) => setSelectedSegmentId(seg.id)}
                    onSeekAudioMs={(ms) => seekAudioMs(ms, true)}
                    onPlayClip={handlePlayClip}
                    onClipCreated={handleClipCreated}
                  />
                </div>
              </div>
            ) : viewMode === "notes" ? (
              <div className="nb-single-pane">
                <SemanticNotesView
                  lectureId={bundle.lecture.id}
                  notes={bundle.notes}
                  clips={bundle.clips}
                  zoomLevel={zoomLevel}
                  currentTimeMs={currentTimeMs}
                  highlightedBlockId={highlightedBlockId}
                  onCitationClick={handleCitationClick}
                  onPlayClip={handlePlayClip}
                  onNotesSaved={handleNotesSaved}
                  onTriggerProcess={() => void handleProcessLecture()}
                  isProcessing={isProcessing}
                />
              </div>
            ) : viewMode === "ink" ? (
              <div className="nb-single-pane">
                <InkNotebook
                  key={bundle.lecture.id}
                  lectureId={bundle.lecture.id}
                  workspaceId={bundle.lecture.workspaceId}
                  initialPages={bundle.inkPages}
                  onPagesChange={handleInkPagesChange}
                  linkContext={{
                    lectureDurationMs: effectiveDurationMs,
                    currentTimeMs,
                    isAudioActive: isPlaying || isRecording || currentTimeMs > 0,
                    notes: bundle.notes,
                    transcript: bundle.transcript,
                    clips: bundle.clips,
                    onSeekAudioMs: (ms) => seekAudioMs(ms, true),
                    onOpenNoteBlock: (blockId) => {
                      setHighlightedBlockId(blockId);
                      setViewMode("split_notes");
                    },
                    onOpenTranscriptSegment: (segId) => {
                      setSelectedSegmentId(segId);
                      setViewMode("split_transcript");
                    },
                    onPlayClip: handlePlayClip,
                  }}
                />
              </div>
            ) : viewMode === "transcript" ? (
              <div className="nb-single-pane">
                <TranscriptInspector
                  lectureId={bundle.lecture.id}
                  segments={bundle.transcript}
                  clips={bundle.clips}
                  currentTimeMs={currentTimeMs}
                  selectedSegmentId={selectedSegmentId}
                  onSelectSegment={(seg) => setSelectedSegmentId(seg.id)}
                  onSeekAudioMs={(ms) => seekAudioMs(ms, true)}
                  onPlayClip={handlePlayClip}
                  onClipCreated={handleClipCreated}
                />
              </div>
            ) : viewMode === "graph" ? (
              <div className="nb-single-pane">
                <ConceptGraphView
                  concepts={bundle.concepts}
                  edges={bundle.conceptEdges}
                  mastery={bundle.mastery}
                  onCitationClick={handleCitationClick}
                />
              </div>
            ) : (
              <div className="nb-single-pane">
                <StudyPanel
                  courseId={bundle.lecture.courseId}
                  lectureId={bundle.lecture.id}
                  flashcards={bundle.flashcards}
                  exercises={bundle.notes?.exercises ?? []}
                  mastery={bundle.mastery}
                  onMasteryUpdated={handleMasteryUpdated}
                  onCitationClick={handleCitationClick}
                />
              </div>
            )}
          </main>

          {queryOpen && activeCourse && (
            <GroundedQueryPanel
              workspaceId={initialData.workspace.id}
              courseId={activeCourse.id}
              lectureId={activeLectureId}
              clips={bundle?.clips ?? []}
              onCitationClick={handleCitationClick}
              onPlayClip={handlePlayClip}
              onClose={() => setQueryOpen(false)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
