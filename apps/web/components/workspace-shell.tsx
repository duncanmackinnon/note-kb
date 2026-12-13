"use client";

import type {
  AudioClipManifest,
  Course,
  EvidenceReference,
  Flashcard,
  InkPage,
  LectureSummary,
  MasteryState,
  NoteDocument,
  SemanticZoomLevel,
  TranscriptSegment,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import { upload as uploadToVercelBlob } from "@vercel/blob/client";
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
  Moon,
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
  Square,
  Sun,
  Trash2,
  UserCheck,
  UserCircle2,
  Volume2,
  X,
} from "lucide-react";
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useId,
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

type SpeechRecognitionAlternativeLike = {
  transcript: string;
};

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

const ZOOM_OPTIONS: Array<{ value: SemanticZoomLevel; label: string }> = [
  { value: "summary", label: "Summary" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep Evidence" },
];

function isPreSlicedClipUrl(url: string): boolean {
  return url.includes("/demo/") || url.includes("clipId=");
}

function measureMediaDurationMs(file: File): Promise<number | undefined> {
  if (!file.type.startsWith("audio/") && !file.type.startsWith("video/")) {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const probe = new Audio();
    let settled = false;

    const finish = (value?: number) => {
      if (settled) return;
      settled = true;
      probe.removeAttribute("src");
      URL.revokeObjectURL(objectUrl);
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(undefined), 3000);
    probe.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = probe.duration;
      finish(Number.isFinite(dur) && dur > 0 ? Math.round(dur * 1000) : undefined);
    };
    probe.onerror = () => {
      window.clearTimeout(timer);
      finish(undefined);
    };
    probe.preload = "metadata";
    probe.src = objectUrl;
  });
}

const THEME_CHANGE_EVENT = "nkb-theme-change";

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getThemeSnapshot(): "light" | "dark" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): "light" | "dark" {
  return "light";
}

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
  const shellId = useId();
  const sidebarNavId = `${shellId}-sidebar`;
  const accountDialogTitleId = `${shellId}-account-title`;

  const [courses, setCourses] = useState<Course[]>(initialData.courses);
  const [lectures, setLectures] = useState<LectureSummary[]>(initialData.lectures);
  const [activeCourseId, setActiveCourseId] = useState<string>(initialData.activeCourseId);
  const [activeLectureId, setActiveLectureId] = useState<string | null>(
    initialData.activeLectureId,
  );
  const [bundle, setBundle] = useState<LectureDetailBundle | null>(
    initialData.activeLectureDetail,
  );
  const [currentUser, setCurrentUser] = useState(initialData.user);

  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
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
  const [loadingSample, setLoadingSample] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "success" | "error";
    text: string;
  } | null>(null);

  // Course & lecture creation/edit state
  const [showNewCourse, setShowNewCourse] = useState(false);
  const [showEmptyCourseForm, setShowEmptyCourseForm] = useState(false);
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseTerm, setNewCourseTerm] = useState("Fall 2026");

  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editCourseCode, setEditCourseCode] = useState("");
  const [editCourseTitle, setEditCourseTitle] = useState("");
  const [editCourseTerm, setEditCourseTerm] = useState("");
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);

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
  const [removingAssetId, setRemovingAssetId] = useState<string | null>(null);

  // Account modal state
  const accountDialogRef = useRef<HTMLDialogElement | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Cross-panel focus highlights
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);

  // Audio playback & live microphone + dictation recording state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [audioDurationMs, setAudioDurationMs] = useState<number>(0);
  const [audioGapNotice, setAudioGapNotice] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [activeClip, setActiveClip] = useState<AudioClipManifest | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isRecordingRef = useRef(false);
  const dictatedLinesRef = useRef<string[]>([]);
  const transcriptDraftRef = useRef(transcriptDraft);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const [liveDictationInterim, setLiveDictationInterim] = useState("");
  const [dictationActive, setDictationActive] = useState(false);

  useEffect(() => {
    transcriptDraftRef.current = transcriptDraft;
  }, [transcriptDraft]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem("nkb-theme", next);
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  // Escape closes mobile drawer
  useEffect(() => {
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape" && isMobileViewport && sidebarOpen) {
        setSidebarOpen(false);
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isMobileViewport, setSidebarOpen, sidebarOpen]);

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
    if (!bundle) return courses.length > 0 ? initialData.dueStudyCount : 0;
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
  }, [bundle, courses.length, initialData.dueStudyCount, nowMs]);

  const effectiveDurationMs = useMemo(() => {
    // The transcript can run longer than the attached audio (the sample lecture ships an
    // opening excerpt), so the timeline spans whichever is longest.
    const maxSeg =
      bundle?.transcript.reduce((max, s) => Math.max(max, s.endMs), 0) ?? 0;
    const longest = Math.max(audioDurationMs, bundle?.lecture.durationMs ?? 0, maxSeg);
    return longest > 0 ? longest : 60_000;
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
        label: `Audio clip (${formatTimestamp(clip.startMs)} to ${formatTimestamp(clip.endMs)})`,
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
      setAudioGapNotice(null);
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
      isRecordingRef.current = false;
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      try {
        speechRecognitionRef.current?.stop();
      } catch {
        // Ignore recognizer teardown errors
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const seekAudioMs = useCallback(
    (timestampMs: number, autoPlay = true) => {
      const clamped = Math.max(0, timestampMs);
      stopClipPlayback();
      setCurrentTimeMs(clamped);

      const audioEl = audioRef.current;
      if (audioEl && bundle?.lecture.audioUrl && audioDurationMs > 0 && clamped > audioDurationMs) {
        audioEl.pause();
        setAudioGapNotice(
          `Audio ends at ${formatTimestamp(audioDurationMs)}. Showing the transcript at ${formatTimestamp(clamped)}.`,
        );
        return;
      }
      setAudioGapNotice(null);
      if (audioEl && bundle?.lecture.audioUrl) {
        audioEl.currentTime = clamped / 1000;
        if (autoPlay) {
          void audioEl.play().catch(() => {});
        }
        return;
      }

      const matchingClip = bundle?.clips.find(
        (c) => clamped >= c.startMs && clamped <= c.endMs && Boolean(c.cloudUrl),
      );
      if (matchingClip?.cloudUrl && clipAudioRef.current && autoPlay) {
        const clipEl = clipAudioRef.current;
        const preSliced = isPreSlicedClipUrl(matchingClip.cloudUrl);
        const targetSec = preSliced
          ? Math.max(0, (clamped - matchingClip.startMs) / 1000)
          : Math.max(0, clamped / 1000);
        setActiveClip(matchingClip);
        clipEl.src = matchingClip.cloudUrl;
        clipEl.onloadedmetadata = () => {
          clipEl.currentTime = targetSec;
          clipEl.playbackRate = playbackRate;
          void clipEl.play().catch(() => {});
        };
      }
    },
    [audioDurationMs, bundle, playbackRate, stopClipPlayback],
  );

  const handlePlayClip = useCallback(
    (clip: AudioClipManifest) => {
      if (!clip.cloudUrl) return;
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      setActiveClip(clip);
      setCurrentTimeMs(clip.startMs);

      const clipEl = clipAudioRef.current;
      if (!clipEl) return;

      const preSliced = isPreSlicedClipUrl(clip.cloudUrl);
      const targetStartSec = preSliced ? 0 : Math.max(0, clip.startMs / 1000);

      const startPlayback = () => {
        try {
          clipEl.currentTime = targetStartSec;
        } catch {
          // Ignore range seek errors before metadata is ready
        }
        clipEl.playbackRate = playbackRate;
        void clipEl.play().catch(() => {});
      };

      if (clipEl.src === clip.cloudUrl && clipEl.readyState >= 1) {
        startPlayback();
      } else {
        clipEl.onloadedmetadata = () => {
          clipEl.onloadedmetadata = null;
          startPlayback();
        };
        clipEl.src = clip.cloudUrl;
      }
    },
    [playbackRate],
  );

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

  function openAccountDialog(defaultTab: "login" | "register" = "login") {
    setAuthMode(defaultTab);
    setAuthError(null);
    accountDialogRef.current?.showModal();
  }

  function closeAccountDialog() {
    accountDialogRef.current?.close();
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const endpoint =
        authMode === "register" ? "/api/v1/auth/register" : "/api/v1/auth/login";
      const payload =
        authMode === "register"
          ? {
              email: authEmail.trim(),
              password: authPassword,
              displayName: authName.trim(),
            }
          : {
              email: authEmail.trim(),
              password: authPassword,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        data?: { user: WorkspaceBootstrapData["user"]; workspaceId: string };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setAuthError(json.error ?? "Authentication failed.");
        return;
      }
      setCurrentUser(json.data.user);
      closeAccountDialog();
      window.location.assign("/");
    } catch {
      setAuthError("Network error while contacting the account service.");
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSignOut() {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
      setCurrentUser(null);
      closeAccountDialog();
      window.location.assign("/");
    } catch {
      setAuthError("Unable to sign out right now.");
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLoadSampleLecture() {
    setLoadingSample(true);
    setStatusNotice({
      tone: "info",
      text: "Loading sample lecture into your private workspace...",
    });
    try {
      const res = await fetch("/api/v1/workspace/sample", { method: "POST" });
      const json = (await res.json()) as {
        data?: {
          loaded: { courseId: string; lectureId: string };
          bootstrap: WorkspaceBootstrapData;
        };
        error?: string;
      };
      if (!res.ok || !json.data?.bootstrap) {
        setStatusNotice({
          tone: "error",
          text: json.error ?? "Unable to load sample lecture.",
        });
        return;
      }

      const nextBoot = json.data.bootstrap;
      setCourses(nextBoot.courses);
      setLectures(nextBoot.lectures);
      setActiveCourseId(nextBoot.activeCourseId);
      setActiveLectureId(nextBoot.activeLectureId);
      setBundle(nextBoot.activeLectureDetail);
      setTitleDraft(nextBoot.activeLectureDetail?.lecture.title ?? "");
      setTranscriptDraft(nextBoot.activeLectureDetail?.lecture.rawTranscriptInput ?? "");
      setViewMode("split_notes");
      setShowEmptyCourseForm(false);
      if (typeof window !== "undefined" && nextBoot.activeLectureId) {
        window.history.replaceState(null, "", `/notes/${nextBoot.activeLectureId}`);
      }
      setStatusNotice({
        tone: "success",
        text: "Loaded sample lecture into your workspace.",
      });
    } catch {
      setStatusNotice({ tone: "error", text: "Network error loading sample lecture." });
    } finally {
      setLoadingSample(false);
    }
  }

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
      setShowEmptyCourseForm(false);
      setShowNewLecture(true);
      if (!bundle) {
        setActiveLectureId(null);
      }
      setStatusNotice({ tone: "success", text: `Created course "${created.title}".` });
    } catch {
      setStatusNotice({ tone: "error", text: "Network error creating course." });
    }
  }

  async function handleUpdateCourse(e: FormEvent, courseId: string) {
    e.preventDefault();
    if (!editCourseTitle.trim()) return;
    try {
      const res = await fetch(`/api/v1/courses/${courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editCourseTitle.trim(),
          code: editCourseCode.trim() || null,
          term: editCourseTerm.trim() || null,
        }),
      });
      const json = (await res.json()) as { data?: Course; error?: string };
      if (!res.ok || !json.data) {
        setStatusNotice({ tone: "error", text: json.error ?? "Unable to update course." });
        return;
      }
      setCourses((prev) => prev.map((c) => (c.id === courseId ? json.data! : c)));
      setEditingCourseId(null);
      setStatusNotice({ tone: "success", text: `Updated "${json.data.title}".` });
    } catch {
      setStatusNotice({ tone: "error", text: "Network error updating course." });
    }
  }

  async function handleDeleteCourse(courseId: string) {
    try {
      const res = await fetch(`/api/v1/courses/${courseId}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setStatusNotice({ tone: "error", text: json.error ?? "Failed to delete course." });
        return;
      }

      const nextCourses = courses.filter((c) => c.id !== courseId);
      const nextLectures = lectures.filter((l) => l.courseId !== courseId);
      setCourses(nextCourses);
      setLectures(nextLectures);
      setConfirmDeleteCourseId(null);

      const nextCourseId =
        activeCourseId === courseId ? (nextCourses[0]?.id ?? "") : activeCourseId;
      setActiveCourseId(nextCourseId);

      if (!bundle || bundle.lecture.courseId === courseId) {
        const nextLecture =
          nextLectures.find((l) => l.courseId === nextCourseId) ?? nextLectures[0] ?? null;
        if (nextLecture) {
          await loadLecture(nextLecture.id, true);
        } else {
          setActiveLectureId(null);
          setBundle(null);
          if (typeof window !== "undefined") {
            window.history.replaceState(null, "", "/");
          }
        }
      }
    } catch {
      setStatusNotice({ tone: "error", text: "Network error deleting course." });
    }
  }

  async function handleProcessLecture(targetLectureId?: string, draftOverride?: string) {
    const id = targetLectureId ?? activeLectureId;
    if (!id) return;
    setIsProcessing(true);
    setStatusNotice({
      tone: "info",
      text: "Running evidence pipeline: speaker attribution, ledgered corrections, notes & study cards...",
    });

    try {
      const activeDraft = draftOverride ?? transcriptDraft;
      if (
        draftOverride !== undefined ||
        (id === activeLectureId &&
          bundle &&
          activeDraft.trim() !== (bundle.lecture.rawTranscriptInput ?? "").trim())
      ) {
        await fetch(`/api/v1/lectures/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawTranscriptInput: activeDraft }),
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
          text:
            json.error ??
            "Lecture processing failed. Upload a transcript, paste notes, or dictate audio first.",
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
        await handleProcessLecture(createdSummary.id, rawText);
      } else {
        setShowSourceDrawer(true);
        setStatusNotice({
          tone: "info",
          text: "Lecture notebook ready. Record mic, attach VTT/SRT/text or audio, or begin writing with your stylus.",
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
        text: "Saved transcript input. Click Process Lecture to rebuild evidence and notes.",
      });
    } else {
      setStatusNotice({ tone: "error", text: "Unable to save transcript draft." });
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

  async function uploadSingleFile(lectureId: string, file: File) {
    const durationMs = await measureMediaDurationMs(file);

    if (initialData.blobEnabled && file.size > 3_500_000) {
      const targetWorkspaceId = bundle?.lecture.workspaceId ?? initialData.workspace.id;
      const blob = await uploadToVercelBlob(
        `workspaces/${targetWorkspaceId}/${lectureId}/${file.name}`,
        file,
        {
          access: "public",
          handleUploadUrl: `/api/v1/lectures/${lectureId}/uploads/blob`,
        },
      );
      const regRes = await fetch(`/api/v1/lectures/${lectureId}/uploads`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          byteSize: file.size,
          url: blob.url,
          ...(durationMs ? { durationMs } : {}),
        }),
      });
      if (!regRes.ok) {
        const errJson = (await regRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error ?? `Failed to attach ${file.name}`);
      }
      return;
    }

    const form = new FormData();
    form.append("file", file);
    if (durationMs) {
      form.append("durationMs", String(durationMs));
    }
    const res = await fetch(`/api/v1/lectures/${lectureId}/uploads`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errJson.error ?? `Upload failed for ${file.name}`);
    }
  }

  async function uploadFilesToActiveLecture(
    files: File[],
    autoProcessAfter = false,
    draftOverride?: string,
  ) {
    if (!activeLectureId || files.length === 0) return;
    setIsUploading(true);
    setStatusNotice({
      tone: "info",
      text: `Uploading ${files.length} source ${files.length === 1 ? "file" : "files"}...`,
    });

    try {
      for (const file of files) {
        await uploadSingleFile(activeLectureId, file);
      }

      await loadLecture(activeLectureId, false);
      if (autoProcessAfter) {
        await handleProcessLecture(activeLectureId, draftOverride);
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

  async function handleRemoveAsset(assetId: string) {
    if (!activeLectureId) return;
    setRemovingAssetId(assetId);
    try {
      const res = await fetch(
        `/api/v1/lectures/${activeLectureId}/uploads?assetId=${encodeURIComponent(assetId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusNotice({ tone: "error", text: json.error ?? "Unable to remove source file." });
        return;
      }
      await loadLecture(activeLectureId, false);
      setStatusNotice({ tone: "info", text: "Removed attached source asset." });
    } finally {
      setRemovingAssetId(null);
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (fileList.length > 0) {
      void uploadFilesToActiveLecture(fileList, false);
    }
  }

  function startSpeechRecognition() {
    if (typeof window === "undefined") return false;
    const win = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const RecognitionCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!RecognitionCtor) return false;

    try {
      const recognition = new RecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onresult = (event) => {
        const elapsed = Math.max(0, Math.round(performance.now() - recordStartPerfRef.current));
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript?.trim() ?? "";
          if (!text) continue;
          if (result?.isFinal) {
            dictatedLinesRef.current.push(`[${formatTimestamp(elapsed)}] Instructor: ${text}`);
          } else {
            interim = `${interim} ${text}`.trim();
          }
        }
        setLiveDictationInterim(interim);
      };

      recognition.onerror = () => {
        // Non-fatal: MediaRecorder still captures audio even if browser speech recognition stalls
      };

      recognition.onend = () => {
        if (isRecordingRef.current) {
          try {
            recognition.start();
          } catch {
            setDictationActive(false);
          }
        } else {
          setDictationActive(false);
        }
      };

      recognition.start();
      speechRecognitionRef.current = recognition;
      setDictationActive(true);
      return true;
    } catch {
      setDictationActive(false);
      return false;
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
      dictatedLinesRef.current = [];
      setLiveDictationInterim("");

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        isRecordingRef.current = false;
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        try {
          speechRecognitionRef.current?.stop();
        } catch {
          // Ignore stop errors
        }
        speechRecognitionRef.current = null;
        setDictationActive(false);

        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        const interimSnapshot = liveDictationInterim.trim();
        const extraLines = [...dictatedLinesRef.current];
        if (interimSnapshot) {
          const finalElapsed = Math.max(
            0,
            Math.round(performance.now() - recordStartPerfRef.current),
          );
          extraLines.push(`[${formatTimestamp(finalElapsed)}] Instructor: ${interimSnapshot}`);
        }
        setLiveDictationInterim("");

        let mergedDraft = transcriptDraftRef.current.trim();
        if (extraLines.length > 0) {
          mergedDraft = [mergedDraft, ...extraLines].filter(Boolean).join("\n");
          setTranscriptDraft(mergedDraft);
        }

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
          void uploadFilesToActiveLecture(
            [recordedFile],
            true,
            extraLines.length > 0 ? mergedDraft : undefined,
          );
        } else if (extraLines.length > 0) {
          void handleProcessLecture(activeLectureId, mergedDraft);
        }
      };

      mediaRecorderRef.current = recorder;
      recordStartPerfRef.current = performance.now();
      isRecordingRef.current = true;
      setRecordingMs(0);
      setCurrentTimeMs(0);
      setIsRecording(true);
      recorder.start(500);

      const hasSpeech = startSpeechRecognition();

      recordTimerRef.current = setInterval(() => {
        const elapsed = Math.round(performance.now() - recordStartPerfRef.current);
        setRecordingMs(elapsed);
        setCurrentTimeMs(elapsed);
      }, 200);

      setStatusNotice({
        tone: "info",
        text: hasSpeech
          ? "Recording audio and live browser speech dictation; stylus strokes are timestamped automatically."
          : "Recording live lecture audio; stylus strokes drawn now are automatically timestamped.",
      });
    } catch {
      isRecordingRef.current = false;
      setStatusNotice({
        tone: "error",
        text: "Microphone permission was denied or no audio input device is available.",
      });
    }
  }

  function stopMicrophoneRecording() {
    isRecordingRef.current = false;
    try {
      speechRecognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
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

  const handleClipDeleted = useCallback((clipId: string) => {
    setActiveClip((curr) => (curr?.id === clipId ? null : curr));
    setBundle((prev) =>
      prev ? { ...prev, clips: prev.clips.filter((c) => c.id !== clipId) } : prev,
    );
  }, []);

  const handleSegmentUpdated = useCallback((segment: TranscriptSegment) => {
    setBundle((prev) =>
      prev
        ? {
            ...prev,
            transcript: prev.transcript.map((item) =>
              item.id === segment.id ? segment : item,
            ),
          }
        : prev,
    );
  }, []);

  const handleFlashcardsChange = useCallback((updated: Flashcard[]) => {
    setBundle((prev) => (prev ? { ...prev, flashcards: updated } : prev));
  }, []);

  const showZoomControl = viewMode === "split_notes" || viewMode === "notes";

  function renderInkPane() {
    if (!bundle) return null;
    return (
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
            if (viewMode !== "split_notes") setViewMode("split_notes");
          },
          onOpenTranscriptSegment: (segId) => {
            setSelectedSegmentId(segId);
            if (viewMode !== "split_transcript") setViewMode("split_transcript");
          },
          onPlayClip: handlePlayClip,
        }}
      />
    );
  }

  function renderNotesPane() {
    if (!bundle) return null;
    return (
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
    );
  }

  function renderTranscriptPane() {
    if (!bundle) return null;
    return (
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
        onClipDeleted={handleClipDeleted}
        onSegmentUpdated={handleSegmentUpdated}
      />
    );
  }

  return (
    <div className={`nb-shell ${sidebarOpen ? "" : "is-sidebar-collapsed"}`}>
      <a href="#main-workspace" className="skip-link">
        Skip to workspace
      </a>

      {/* Hidden audio and file input elements */}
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
        onEnded={() => {
          setIsPlaying(false);
          if (audioDurationMs > 0 && effectiveDurationMs > audioDurationMs + 1000) {
            setAudioGapNotice(
              `Audio ends at ${formatTimestamp(audioDurationMs)}. The transcript continues to ${formatTimestamp(effectiveDurationMs)}.`,
            );
          }
        }}
      />
      <audio
        ref={clipAudioRef}
        preload="none"
        onTimeUpdate={(e) => {
          if (!activeClip?.cloudUrl) return;
          if (isPreSlicedClipUrl(activeClip.cloudUrl)) {
            setCurrentTimeMs(
              activeClip.startMs + Math.round(e.currentTarget.currentTime * 1000),
            );
          } else {
            const posMs = Math.round(e.currentTarget.currentTime * 1000);
            setCurrentTimeMs(posMs);
            if (posMs >= activeClip.endMs) {
              e.currentTarget.pause();
              setActiveClip(null);
            }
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

      {/* Native Account Modal */}
      <dialog
        ref={accountDialogRef}
        className="account-dialog"
        aria-labelledby={accountDialogTitleId}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeAccountDialog();
        }}
      >
        <div className="account-dialog-inner">
          <div className="account-dialog-head">
            <div>
              <h2 id={accountDialogTitleId}>
                {currentUser ? "Workspace Account" : "Sync Your Workspace"}
              </h2>
              <p className="muted-meta" style={{ margin: "2px 0 0" }}>
                {currentUser
                  ? "Signed-in account synced with cloud storage."
                  : "Sign in or create an account to keep your guest workspace across devices."}
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={closeAccountDialog}
              aria-label="Close account dialog"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          {authError && (
            <div className="error-banner" role="alert">
              {authError}
            </div>
          )}

          {currentUser ? (
            <div className="account-dialog-form">
              <div className="inspector-mastery-card">
                <div className="mastery-bar-header">
                  <span>Signed in as</span>
                  <strong>{currentUser.displayName ?? "Notebook user"}</strong>
                </div>
                <p className="muted-meta" style={{ margin: 0 }}>
                  {currentUser.email ?? "Local user"} · Workspace {initialData.workspace.id}
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={authSubmitting}
                onClick={() => void handleSignOut()}
              >
                {authSubmitting ? "Signing out..." : "Sign out to fresh guest session"}
              </button>
            </div>
          ) : (
            <>
              <div className="account-dialog-tabs" role="tablist" aria-label="Account mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === "login"}
                  className={`mode-pill ${authMode === "login" ? "active" : ""}`}
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError(null);
                  }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === "register"}
                  className={`mode-pill ${authMode === "register" ? "active" : ""}`}
                  onClick={() => {
                    setAuthMode("register");
                    setAuthError(null);
                  }}
                >
                  Create account
                </button>
              </div>

              <form className="account-dialog-form" onSubmit={(e) => void handleAuthSubmit(e)}>
                {authMode === "register" && (
                  <label className="field-label" htmlFor={`${shellId}-auth-name`}>
                    <span>Display name</span>
                    <input
                      id={`${shellId}-auth-name`}
                      type="text"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="Ada Lovelace"
                      required
                    />
                  </label>
                )}

                <label className="field-label" htmlFor={`${shellId}-auth-email`}>
                  <span>Email address</span>
                  <input
                    id={`${shellId}-auth-email`}
                    type="email"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@university.edu"
                    required
                  />
                </label>

                <label className="field-label" htmlFor={`${shellId}-auth-password`}>
                  <span>Password</span>
                  <input
                    id={`${shellId}-auth-password`}
                    type="password"
                    minLength={authMode === "register" ? 8 : 1}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder={authMode === "register" ? "At least 8 characters" : "Enter password"}
                    required
                  />
                </label>

                <button type="submit" className="btn-primary" disabled={authSubmitting}>
                  {authSubmitting
                    ? "Working..."
                    : authMode === "register"
                      ? "Create account & claim workspace"
                      : "Sign in to workspace"}
                </button>
              </form>
            </>
          )}
        </div>
      </dialog>

      {/* Left Course & Lecture Sidebar */}
      {sidebarOpen && (
        <button
          type="button"
          className="nb-sidebar-backdrop"
          aria-label="Close course navigation drawer"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {sidebarOpen && (
        <aside
          id={sidebarNavId}
          className="nb-sidebar"
          aria-label="Courses and lectures"
        >
          <div className="nb-brand-row">
            <div className="nb-brand">
              <span className="nb-brand-rule" aria-hidden="true" />
              <div>
                <div className="nb-brand-title">Note KB</div>
                <div className="nb-brand-sub">
                  {initialData.mode === "postgres" ? "Cloud Workspace" : "Local Notebook"}
                </div>
              </div>
            </div>
            <div className="composer-btns">
              <button
                type="button"
                className="icon-btn"
                onClick={toggleTheme}
                aria-pressed={theme === "dark"}
                aria-label={
                  theme === "dark" ? "Switch to light paper theme" : "Switch to dark walnut theme"
                }
                title={theme === "dark" ? "Light theme" : "Dark theme"}
              >
                {theme === "dark" ? (
                  <Sun size={15} aria-hidden="true" />
                ) : (
                  <Moon size={15} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSidebarOpen(false)}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose size={16} aria-hidden="true" />
              </button>
            </div>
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
                <FolderPlus size={13} aria-hidden="true" />
                <span>New</span>
              </button>
            </div>

            {courses.length === 0 ? (
              <p className="sidebar-empty-hint" style={{ marginTop: 0 }}>
                No courses yet. Create your first course or load the sample lecture below.
              </p>
            ) : (
              <div className="course-pill-list" role="tablist" aria-label="Courses">
                {courses.map((course) => {
                  const isSelected = course.id === activeCourseId;
                  const isEditingThis = editingCourseId === course.id;
                  const confirmingDelete = confirmDeleteCourseId === course.id;

                  if (isEditingThis) {
                    return (
                      <form
                        key={course.id}
                        className="sidebar-inline-form"
                        onSubmit={(e) => void handleUpdateCourse(e, course.id)}
                      >
                        <div className="form-row-2">
                          <label className="field-label" htmlFor={`${shellId}-edit-code`}>
                            <span>Code</span>
                            <input
                              id={`${shellId}-edit-code`}
                              type="text"
                              value={editCourseCode}
                              onChange={(e) => setEditCourseCode(e.target.value)}
                            />
                          </label>
                          <label className="field-label" htmlFor={`${shellId}-edit-term`}>
                            <span>Term</span>
                            <input
                              id={`${shellId}-edit-term`}
                              type="text"
                              value={editCourseTerm}
                              onChange={(e) => setEditCourseTerm(e.target.value)}
                            />
                          </label>
                        </div>
                        <label className="field-label" htmlFor={`${shellId}-edit-title`}>
                          <span>Title</span>
                          <input
                            id={`${shellId}-edit-title`}
                            type="text"
                            value={editCourseTitle}
                            onChange={(e) => setEditCourseTitle(e.target.value)}
                            required
                          />
                        </label>
                        <div className="sidebar-form-actions">
                          <button type="submit" className="btn-primary btn-xs">
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-xs"
                            onClick={() => setEditingCourseId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={course.id}
                      className={`course-pill-row ${isSelected ? "is-active" : ""}`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        className="course-pill"
                        onClick={() => handleCourseSelect(course.id)}
                      >
                        <span className="course-code">{course.code || "COURSE"}</span>
                        <span className="course-name">{course.title}</span>
                      </button>

                      {confirmingDelete ? (
                        <div className="lecture-delete-confirm">
                          <button
                            type="button"
                            className="btn-danger-xs"
                            onClick={() => void handleDeleteCourse(course.id)}
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-xs"
                            onClick={() => setConfirmDeleteCourseId(null)}
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="icon-btn-subtle"
                            aria-label={`Edit course ${course.title}`}
                            title="Edit course"
                            onClick={() => {
                              setEditingCourseId(course.id);
                              setEditCourseCode(course.code ?? "");
                              setEditCourseTerm(course.term ?? "");
                              setEditCourseTitle(course.title);
                            }}
                          >
                            <Pencil size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn-subtle"
                            aria-label={`Delete course ${course.title}`}
                            title="Delete course"
                            onClick={() => setConfirmDeleteCourseId(course.id)}
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {showNewCourse && (
              <form className="sidebar-inline-form" onSubmit={(e) => void handleCreateCourse(e)}>
                <div className="form-row-2">
                  <label className="field-label" htmlFor={`${shellId}-new-course-code`}>
                    <span>Code</span>
                    <input
                      id={`${shellId}-new-course-code`}
                      type="text"
                      placeholder="PHYS 201"
                      value={newCourseCode}
                      onChange={(e) => setNewCourseCode(e.target.value)}
                    />
                  </label>
                  <label className="field-label" htmlFor={`${shellId}-new-course-term`}>
                    <span>Term</span>
                    <input
                      id={`${shellId}-new-course-term`}
                      type="text"
                      placeholder="Fall 2026"
                      value={newCourseTerm}
                      onChange={(e) => setNewCourseTerm(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field-label" htmlFor={`${shellId}-new-course-title`}>
                  <span>Course title</span>
                  <input
                    id={`${shellId}-new-course-title`}
                    type="text"
                    required
                    placeholder="Electromagnetism"
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                  />
                </label>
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
              <span className="sidebar-label">Lectures ({courseLectures.length})</span>
              {activeCourseId && (
                <button
                  type="button"
                  className="text-action-btn"
                  onClick={() => setShowNewLecture((v) => !v)}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>New Lecture</span>
                </button>
              )}
            </div>

            {showNewLecture && activeCourseId && (
              <form className="sidebar-inline-form" onSubmit={(e) => void handleCreateLecture(e)}>
                <label className="field-label" htmlFor={`${shellId}-new-lec-title`}>
                  <span>Lecture title</span>
                  <input
                    id={`${shellId}-new-lec-title`}
                    type="text"
                    required
                    placeholder="Lec 4: Backpropagation"
                    value={newLectureTitle}
                    onChange={(e) => setNewLectureTitle(e.target.value)}
                  />
                </label>
                <label className="field-label" htmlFor={`${shellId}-new-lec-text`}>
                  <span>Transcript or notes (optional)</span>
                  <textarea
                    id={`${shellId}-new-lec-text`}
                    rows={4}
                    placeholder="Paste VTT, SRT, [00:12] turns, or lecture notes..."
                    value={newLectureTranscript}
                    onChange={(e) => setNewLectureTranscript(e.target.value)}
                  />
                </label>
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
                  {activeCourseId
                    ? "No lectures in this course yet. Create one above to start writing or recording."
                    : "Select or create a course above first."}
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
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Account, Sample & Spaced-Repetition Due Footer */}
          <div className="sidebar-footer">
            {bundle && (
              <button
                type="button"
                className={`study-due-card ${viewMode === "study" ? "is-active" : ""}`}
                onClick={() => setViewMode("study")}
              >
                <GraduationCap size={18} aria-hidden="true" />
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
            )}

            <button
              type="button"
              className="btn-secondary btn-xs sidebar-sample-btn"
              disabled={loadingSample}
              onClick={() => void handleLoadSampleLecture()}
            >
              <BookOpen size={13} aria-hidden="true" />
              <span>{loadingSample ? "Loading sample lecture..." : "Load sample lecture"}</span>
            </button>

            <div className="sidebar-account-row">
              <span className="muted-meta" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {currentUser ? currentUser.displayName || currentUser.email : "Private guest workspace"}
              </span>
              <button
                type="button"
                className="btn-ghost btn-xs"
                onClick={() => openAccountDialog(currentUser ? "login" : "login")}
              >
                {currentUser ? (
                  <UserCheck size={13} aria-hidden="true" />
                ) : (
                  <UserCircle2 size={13} aria-hidden="true" />
                )}
                <span>{currentUser ? "Account" : "Sign in"}</span>
              </button>
            </div>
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
                  className="btn-secondary btn-xs mobile-rail-trigger"
                  onClick={() => setSidebarOpen(true)}
                  aria-expanded={sidebarOpen}
                  aria-controls={sidebarNavId}
                >
                  <PanelLeftOpen size={14} aria-hidden="true" />
                  <span>Courses</span>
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
                    <label htmlFor={`${shellId}-title-edit`} className="sr-only">
                      Lecture title
                    </label>
                    <input
                      id={`${shellId}-title-edit`}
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
                      <Check size={15} aria-hidden="true" />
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
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                  </div>
                )
              ) : (
                <h1>{courses.length === 0 ? "Note KB Workspace" : "Select or create a lecture"}</h1>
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

            {/* Capture, Upload, Source & Account Controls */}
            <div className="nb-capture-actions">
              {bundle && (
                <>
                  {isRecording ? (
                    <button
                      type="button"
                      className="btn-record is-recording"
                      onClick={stopMicrophoneRecording}
                    >
                      <Square size={13} aria-hidden="true" />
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
                      <Mic size={14} aria-hidden="true" />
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
                    {isUploading ? (
                      <Loader2 size={14} className="spin" aria-hidden="true" />
                    ) : (
                      <FileUp size={14} aria-hidden="true" />
                    )}
                    <span>Upload Audio / VTT</span>
                  </button>

                  <button
                    type="button"
                    className={`btn-secondary ${showSourceDrawer ? "is-active" : ""}`}
                    onClick={() => setShowSourceDrawer((v) => !v)}
                  >
                    <FileText size={14} aria-hidden="true" />
                    <span>Source Text</span>
                  </button>

                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handleProcessLecture()}
                    disabled={isProcessing || isRecording}
                  >
                    {isProcessing ? (
                      <Loader2 size={14} className="spin" aria-hidden="true" />
                    ) : bundle.lecture.status === "ready" ? (
                      <RefreshCw size={14} aria-hidden="true" />
                    ) : (
                      <Play size={14} aria-hidden="true" />
                    )}
                    <span>
                      {isProcessing
                        ? "Processing..."
                        : bundle.lecture.status === "ready"
                          ? "Reprocess"
                          : "Process Lecture"}
                    </span>
                  </button>
                </>
              )}

              {!sidebarOpen && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={toggleTheme}
                    aria-pressed={theme === "dark"}
                    aria-label={
                      theme === "dark"
                        ? "Switch to light paper theme"
                        : "Switch to dark walnut theme"
                    }
                  >
                    {theme === "dark" ? (
                      <Sun size={15} aria-hidden="true" />
                    ) : (
                      <Moon size={15} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    onClick={() => openAccountDialog("login")}
                  >
                    {currentUser ? (
                      <UserCheck size={13} aria-hidden="true" />
                    ) : (
                      <UserCircle2 size={13} aria-hidden="true" />
                    )}
                    <span>{currentUser ? currentUser.displayName || "Account" : "Sign in"}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Live Dictation Strip during Recording */}
          {isRecording && (
            <div className="live-dictation-strip" role="status" aria-live="polite">
              <span className="live-dictation-dot" aria-hidden="true" />
              <strong>{dictationActive ? "Live dictation:" : "Live audio:"}</strong>
              <span>
                {liveDictationInterim ||
                  (dictationActive
                    ? "Listening for spoken lecture turns..."
                    : "Recording microphone stream; attach transcript text or use an ASR key after stopping.")}
              </span>
            </div>
          )}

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
                {isPlaying ? (
                  <Pause size={15} aria-hidden="true" />
                ) : (
                  <Play size={15} aria-hidden="true" />
                )}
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

              {audioGapNotice && !activeClip && (
                <div className="active-clip-badge audio-gap-badge" role="status">
                  <Volume2 size={13} aria-hidden="true" />
                  <span>{audioGapNotice}</span>
                  <button
                    type="button"
                    onClick={() => setAudioGapNotice(null)}
                    aria-label="Dismiss audio notice"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              )}

              {activeClip && (
                <div className="active-clip-badge">
                  <Volume2 size={13} aria-hidden="true" />
                  <span>
                    Clip {formatTimestamp(activeClip.startMs)} to{" "}
                    {formatTimestamp(activeClip.endMs)}
                  </span>
                  <button
                    type="button"
                    onClick={stopClipPlayback}
                    aria-label="Stop clip preview"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="playback-rate-group" role="group" aria-label="Playback speed">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={playbackRate === rate}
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
                    <code>[00:15] Prof: ...</code>), or raw notes. Raw ASR evidence and AI
                    reconstructions remain strictly separated.
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowSourceDrawer(false)}
                  aria-label="Close source drawer"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>

              {bundle.lecture.sourceAssets.length > 0 && (
                <div className="source-asset-chips">
                  {bundle.lecture.sourceAssets.map((asset) => (
                    <span key={asset.id} className="source-asset-chip">
                      <AudioLines size={13} aria-hidden="true" />
                      <span>{asset.fileName}</span>
                      <small>{Math.max(1, Math.round(asset.byteSize / 1024))} KB</small>
                      <button
                        type="button"
                        className="source-asset-remove"
                        aria-label={`Remove asset ${asset.fileName}`}
                        disabled={removingAssetId === asset.id}
                        onClick={() => void handleRemoveAsset(asset.id)}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <label className="field-label" htmlFor={`${shellId}-source-transcript`}>
                <span>Transcript or source notes</span>
                <textarea
                  id={`${shellId}-source-transcript`}
                  rows={5}
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                  placeholder="Paste WebVTT, SRT, timestamped transcript ([00:12] Instructor: ...), or lecture text here..."
                />
              </label>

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
                  <Play size={14} aria-hidden="true" />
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
                  aria-pressed={viewMode === "split_notes"}
                  className={`view-tab ${viewMode === "split_notes" ? "is-active" : ""}`}
                  onClick={() => setViewMode("split_notes")}
                >
                  <Columns2 size={14} aria-hidden="true" />
                  <span>Ink + Notes</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "split_transcript"}
                  className={`view-tab ${viewMode === "split_transcript" ? "is-active" : ""}`}
                  onClick={() => setViewMode("split_transcript")}
                >
                  <AudioLines size={14} aria-hidden="true" />
                  <span>Ink + Transcript</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "notes"}
                  className={`view-tab ${viewMode === "notes" ? "is-active" : ""}`}
                  onClick={() => setViewMode("notes")}
                >
                  <BookOpen size={14} aria-hidden="true" />
                  <span>Semantic Notes</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "ink"}
                  className={`view-tab ${viewMode === "ink" ? "is-active" : ""}`}
                  onClick={() => setViewMode("ink")}
                >
                  <PenTool size={14} aria-hidden="true" />
                  <span>Ink Notebook</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "transcript"}
                  className={`view-tab ${viewMode === "transcript" ? "is-active" : ""}`}
                  onClick={() => setViewMode("transcript")}
                >
                  <FileText size={14} aria-hidden="true" />
                  <span>Transcript ({bundle.transcript.length})</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "graph"}
                  className={`view-tab ${viewMode === "graph" ? "is-active" : ""}`}
                  onClick={() => setViewMode("graph")}
                >
                  <Network size={14} aria-hidden="true" />
                  <span>Concept Graph ({bundle.concepts.length})</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "study"}
                  className={`view-tab ${viewMode === "study" ? "is-active" : ""}`}
                  onClick={() => setViewMode("study")}
                >
                  <Brain size={14} aria-hidden="true" />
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
                        aria-pressed={zoomLevel === opt.value}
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
                  aria-pressed={queryOpen}
                  className={`btn-query-toggle ${queryOpen ? "is-active" : ""}`}
                  onClick={() => setQueryOpen((v) => !v)}
                >
                  <Search size={14} aria-hidden="true" />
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
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        {/* Active Workspace Stage + Optional Grounded Query Drawer */}
        <div className={`nb-stage-shell ${queryOpen && activeCourse ? "has-query-drawer" : ""}`}>
          <main id="main-workspace" className="nb-stage">
            {loadingLecture ? (
              <div className="empty-panel-state">
                <Loader2 size={26} className="spin" aria-hidden="true" />
                <h2>Loading lecture workspace...</h2>
              </div>
            ) : !bundle ? (
              <div className="empty-panel-state">
                <BookOpen size={30} aria-hidden="true" />
                <h2>
                  {courses.length === 0
                    ? "Start your private lecture fieldbook"
                    : "Create or select a lecture notebook"}
                </h2>
                <p>
                  {courses.length === 0
                    ? "Create a course to record live lectures, upload VTT/audio, draw timestamped ink, and generate flashcards, or load a full sample lecture."
                    : `Create a lecture inside ${activeCourse?.title ?? "your course"} to write stylus notes, record audio, and generate grounded study materials.`}
                </p>

                {courses.length === 0 && showEmptyCourseForm && (
                  <form
                    className="sidebar-inline-form"
                    style={{ width: "100%", maxWidth: "420px", textAlign: "left" }}
                    onSubmit={(e) => void handleCreateCourse(e)}
                  >
                    <div className="form-row-2">
                      <label className="field-label" htmlFor={`${shellId}-empty-code`}>
                        <span>Course code</span>
                        <input
                          id={`${shellId}-empty-code`}
                          type="text"
                          placeholder="CS 229"
                          value={newCourseCode}
                          onChange={(e) => setNewCourseCode(e.target.value)}
                        />
                      </label>
                      <label className="field-label" htmlFor={`${shellId}-empty-term`}>
                        <span>Term</span>
                        <input
                          id={`${shellId}-empty-term`}
                          type="text"
                          placeholder="Fall 2026"
                          value={newCourseTerm}
                          onChange={(e) => setNewCourseTerm(e.target.value)}
                        />
                      </label>
                    </div>
                    <label className="field-label" htmlFor={`${shellId}-empty-title`}>
                      <span>Course title</span>
                      <input
                        id={`${shellId}-empty-title`}
                        type="text"
                        required
                        placeholder="Machine Learning Systems"
                        value={newCourseTitle}
                        onChange={(e) => setNewCourseTitle(e.target.value)}
                      />
                    </label>
                    <div className="sidebar-form-actions">
                      <button type="submit" className="btn-primary btn-xs">
                        Create Course
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-xs"
                        onClick={() => setShowEmptyCourseForm(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="empty-state-actions">
                  {courses.length === 0 ? (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => setShowEmptyCourseForm((v) => !v)}
                    >
                      <FolderPlus size={15} aria-hidden="true" />
                      <span>Create first course</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        setSidebarOpen(true);
                        setShowNewLecture(true);
                      }}
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>New lecture in {activeCourse?.code || activeCourse?.title}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={loadingSample}
                    onClick={() => void handleLoadSampleLecture()}
                  >
                    <BookOpen size={15} aria-hidden="true" />
                    <span>
                      {loadingSample ? "Loading sample lecture..." : "Load sample lecture"}
                    </span>
                  </button>
                </div>
              </div>
            ) : viewMode === "split_notes" ? (
              <div className="nb-split-grid">
                <div className="nb-pane">{renderInkPane()}</div>
                <div className="nb-pane">{renderNotesPane()}</div>
              </div>
            ) : viewMode === "split_transcript" ? (
              <div className="nb-split-grid">
                <div className="nb-pane">{renderInkPane()}</div>
                <div className="nb-pane">{renderTranscriptPane()}</div>
              </div>
            ) : viewMode === "notes" ? (
              <div className="nb-single-pane">{renderNotesPane()}</div>
            ) : viewMode === "ink" ? (
              <div className="nb-single-pane">{renderInkPane()}</div>
            ) : viewMode === "transcript" ? (
              <div className="nb-single-pane">{renderTranscriptPane()}</div>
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
                  onFlashcardsChange={handleFlashcardsChange}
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
