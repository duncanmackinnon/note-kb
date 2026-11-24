import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

import type {
  AudioClipManifest,
  Concept,
  ConceptEdge,
  Course,
  Exercise,
  Flashcard,
  InkPage,
  LectureSummary,
  MasteryState,
  NoteDocument,
  QueryRequest,
  QueryResponse,
  StudyEventRecord,
  StudyReviewRequest,
  TimelineEvent,
  TranscriptSegment,
  TranscriptView,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";

import { cutAudioClipOpus, processLocalLecture } from "./ingestion";
import { applyStudyReview, composeGroundedQueryResponse } from "./search-and-study";
import {
  getLectureMediaDir,
  mutateStore,
  readStore,
  removeLectureMediaDir,
  saveLocalMediaAsset,
  toLectureSummary,
} from "./store/local-store";
import type { StoredLectureRecord } from "./store/seed-data";

export function isSupabaseCloudMode(): boolean {
  return Boolean(
    process.env.DEMO_MODE === "false" &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

export type LectureDetailBundle = {
  lecture: StoredLectureRecord;
  transcript: TranscriptSegment[];
  notes: NoteDocument | null;
  clips: AudioClipManifest[];
  inkPages: InkPage[];
  concepts: Concept[];
  conceptEdges: ConceptEdge[];
  flashcards: Flashcard[];
  mastery: MasteryState[];
};

export type WorkspaceBootstrapData = {
  mode: "local" | "supabase";
  workspace: { id: string; name: string };
  courses: Course[];
  lectures: LectureSummary[];
  activeCourseId: string;
  activeLectureId: string | null;
  activeLectureDetail: LectureDetailBundle | null;
  dueStudyCount: number;
};

export async function getWorkspaceBootstrap(
  requestedLectureId?: string,
): Promise<WorkspaceBootstrapData> {
  const store = await readStore();
  const summaries = store.lectures.map(toLectureSummary);

  const chosenLecture =
    (requestedLectureId
      ? store.lectures.find((l) => l.id === requestedLectureId)
      : undefined) ??
    store.lectures.find((l) => l.status === "ready") ??
    store.lectures[0] ??
    null;

  const activeCourseId =
    chosenLecture?.courseId ?? store.courses[0]?.id ?? "course-default";

  const nowMs = Date.now();
  const dueStudyCount = Object.values(store.mastery).filter((m) => {
    if (m.mastery < 0.7) return true;
    return m.dueAt ? Date.parse(m.dueAt) <= nowMs : false;
  }).length;

  const activeLectureDetail = chosenLecture
    ? await getLectureDetailBundle(chosenLecture.id)
    : null;

  return {
    mode: isSupabaseCloudMode() ? "supabase" : "local",
    workspace: store.workspace,
    courses: store.courses,
    lectures: summaries,
    activeCourseId,
    activeLectureId: chosenLecture?.id ?? null,
    activeLectureDetail,
    dueStudyCount,
  };
}

export async function getLectureDetailBundle(
  lectureId: string,
): Promise<LectureDetailBundle | null> {
  const store = await readStore();
  const lecture = store.lectures.find((l) => l.id === lectureId);
  if (!lecture) return null;

  const courseConcepts = store.concepts[lecture.courseId] ?? [];
  const masteryStates = courseConcepts.map(
    (concept) =>
      store.mastery[concept.id] ?? {
        conceptId: concept.id,
        label: concept.label,
        mastery: concept.mastery ?? 0.5,
        confidence: 0.5,
        lastReviewedAt: null,
        dueAt: null,
        prerequisiteGapIds: [],
        commonErrors: [],
      },
  );

  const inkPages =
    store.inkPages[lectureId] && store.inkPages[lectureId]!.length > 0
      ? store.inkPages[lectureId]!
      : [
          {
            id: `ink-page-${lectureId}-1`,
            workspaceId: store.workspace.id,
            lectureId,
            pageNumber: 1,
            paperTemplate: "ruled" as const,
            strokes: [],
            updatedAt: new Date().toISOString(),
          },
        ];

  return {
    lecture,
    transcript: store.transcripts[lectureId] ?? [],
    notes: store.notes[lectureId] ?? null,
    clips: store.clips[lectureId] ?? [],
    inkPages,
    concepts: courseConcepts,
    conceptEdges: store.conceptEdges[lecture.courseId] ?? [],
    flashcards: store.flashcards[lecture.courseId] ?? [],
    mastery: masteryStates,
  };
}

export async function listCourses(): Promise<Course[]> {
  const store = await readStore();
  return store.courses;
}

export async function createCourse(input: {
  title: string;
  code?: string | null | undefined;
  term?: string | null | undefined;
  description?: string | undefined;
}): Promise<Course> {
  return mutateStore((draft) => {
    const course: Course = {
      id: `course-${crypto.randomUUID().slice(0, 8)}`,
      workspaceId: draft.workspace.id,
      title: input.title.trim(),
      code: input.code?.trim() || null,
      term: input.term?.trim() || null,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    };
    draft.courses.push(course);
    draft.concepts[course.id] = [];
    draft.conceptEdges[course.id] = [];
    draft.flashcards[course.id] = [];
    return course;
  });
}

export async function listLectures(courseId?: string): Promise<LectureSummary[]> {
  const store = await readStore();
  const filtered = courseId
    ? store.lectures.filter((l) => l.courseId === courseId)
    : store.lectures;
  return filtered.map(toLectureSummary);
}

export async function getLecture(lectureId: string): Promise<LectureSummary | null> {
  const store = await readStore();
  const found = store.lectures.find((l) => l.id === lectureId);
  return found ? toLectureSummary(found) : null;
}

export async function getLectureRecord(
  lectureId: string,
): Promise<StoredLectureRecord | null> {
  const store = await readStore();
  return store.lectures.find((l) => l.id === lectureId) ?? null;
}

export async function createLecture(input: {
  courseId: string;
  title: string;
  occurredAt?: string | undefined;
  rawTranscriptInput?: string | undefined;
}): Promise<StoredLectureRecord> {
  return mutateStore((draft) => {
    const now = new Date().toISOString();
    const id = `lecture-${crypto.randomUUID().slice(0, 8)}`;
    const record: StoredLectureRecord = {
      id,
      workspaceId: draft.workspace.id,
      courseId: input.courseId,
      title: input.title.trim(),
      occurredAt: input.occurredAt ?? now,
      durationMs: 1_000,
      status: "draft",
      processingProgress: 0,
      professorLabel: null,
      professorConfidence: null,
      topicLabels: [],
      audioUrl: null,
      transcriptSegmentCount: 0,
      sourceAssets: [],
      ...(input.rawTranscriptInput?.trim()
        ? { rawTranscriptInput: input.rawTranscriptInput.trim() }
        : {}),
      processingStage: null,
      processingError: null,
      createdAt: now,
      updatedAt: now,
    };
    draft.lectures.unshift(record);
    draft.inkPages[id] = [
      {
        id: `ink-page-${id}-1`,
        workspaceId: draft.workspace.id,
        lectureId: id,
        pageNumber: 1,
        paperTemplate: "ruled",
        strokes: [],
        updatedAt: now,
      },
    ];
    return record;
  });
}

export async function updateLecture(
  lectureId: string,
  patch: {
    title?: string | undefined;
    rawTranscriptInput?: string | undefined;
  },
): Promise<StoredLectureRecord | null> {
  return mutateStore((draft) => {
    const lecture = draft.lectures.find((l) => l.id === lectureId);
    if (!lecture) return null;
    if (typeof patch.title === "string" && patch.title.trim()) {
      lecture.title = patch.title.trim();
      if (draft.notes[lectureId]) {
        draft.notes[lectureId]!.title = lecture.title;
      }
    }
    if (typeof patch.rawTranscriptInput === "string") {
      lecture.rawTranscriptInput = patch.rawTranscriptInput;
    }
    lecture.updatedAt = new Date().toISOString();
    return lecture;
  });
}

export async function deleteLecture(lectureId: string): Promise<boolean> {
  const removed = await mutateStore((draft) => {
    const index = draft.lectures.findIndex((l) => l.id === lectureId);
    if (index === -1) return false;
    const [lecture] = draft.lectures.splice(index, 1);
    delete draft.transcripts[lectureId];
    delete draft.notes[lectureId];
    delete draft.clips[lectureId];
    delete draft.inkPages[lectureId];
    if (lecture) {
      draft.flashcards[lecture.courseId] = (
        draft.flashcards[lecture.courseId] ?? []
      ).filter((fc) => fc.lectureId !== lectureId);
    }
    return true;
  });
  if (removed) {
    await removeLectureMediaDir(lectureId);
  }
  return removed;
}

export async function storeUploadedFileForLecture(params: {
  lectureId: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<{ assetId: string; audioUrl: string | null }> {
  const assetId = `asset-${crypto.randomUUID().slice(0, 8)}`;
  const sha256 = createHash("sha256").update(params.bytes).digest("hex");
  const asset = await saveLocalMediaAsset({
    lectureId: params.lectureId,
    assetId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    bytes: params.bytes,
    sha256,
  });

  await mutateStore((draft) => {
    const lecture = draft.lectures.find((l) => l.id === params.lectureId);
    if (!lecture) throw new Error("Lecture not found");
    lecture.sourceAssets.push(asset);
    if (asset.publicUrl) {
      lecture.audioUrl = asset.publicUrl;
    }
    lecture.updatedAt = new Date().toISOString();
  });

  return { assetId: asset.id, audioUrl: asset.publicUrl };
}

export async function resolveLectureAudioSource(params: {
  lectureId: string;
  assetId?: string | null;
  clipId?: string | null;
}): Promise<{ filePath: string; mimeType: string } | null> {
  if (params.clipId) {
    const clipPath = path.join(
      getLectureMediaDir(params.lectureId),
      "clips",
      `${params.clipId}.opus`,
    );
    if (existsSync(clipPath)) {
      return { filePath: clipPath, mimeType: "audio/ogg; codecs=opus" };
    }
  }

  const store = await readStore();
  const lecture = store.lectures.find((l) => l.id === params.lectureId);
  if (!lecture) return null;

  const asset = params.assetId
    ? lecture.sourceAssets.find((a) => a.id === params.assetId)
    : [...lecture.sourceAssets]
        .reverse()
        .find((a) => (a.kind === "audio" || a.kind === "video") && a.localFilePath);

  if (asset?.localFilePath && existsSync(asset.localFilePath)) {
    return { filePath: asset.localFilePath, mimeType: asset.mimeType };
  }
  return null;
}

export async function triggerLectureProcessing(lectureId: string) {
  return processLocalLecture(lectureId);
}

export async function getTranscript(
  lectureId: string,
  view: TranscriptView,
): Promise<Array<TranscriptSegment & { displayText: string | null }> | null> {
  const store = await readStore();
  const lecture = store.lectures.find((l) => l.id === lectureId);
  if (!lecture) return null;
  const segments = store.transcripts[lectureId] ?? [];
  return segments
    .filter((segment) => view !== "focused" || !segment.collapsedInFocusedView)
    .map((segment) => ({
      ...segment,
      displayText:
        view === "evidence"
          ? segment.evidenceText
          : view === "corrected"
            ? segment.correctedText
            : segment.focusedText,
    }));
}

export async function getNotes(lectureId: string): Promise<NoteDocument | null> {
  const store = await readStore();
  return store.notes[lectureId] ?? null;
}

export async function saveNotes(
  lectureId: string,
  document: NoteDocument,
): Promise<NoteDocument> {
  return mutateStore((draft) => {
    const nextDoc: NoteDocument = {
      ...document,
      lectureId,
      version: (draft.notes[lectureId]?.version ?? 0) + 1,
    };
    draft.notes[lectureId] = nextDoc;
    return nextDoc;
  });
}

export async function getClips(lectureId: string): Promise<AudioClipManifest[]> {
  const store = await readStore();
  return store.clips[lectureId] ?? [];
}

export async function createCustomClip(params: {
  lectureId: string;
  title: string;
  startMs: number;
  endMs: number;
  transcript: string;
  speakerId?: string | undefined;
}): Promise<AudioClipManifest> {
  const store = await readStore();
  const lecture = store.lectures.find((l) => l.id === params.lectureId);
  if (!lecture) throw new Error("Lecture not found");

  const clipId = `clip-${crypto.randomUUID().slice(0, 8)}`;
  const audioAsset = [...lecture.sourceAssets]
    .reverse()
    .find((a) => (a.kind === "audio" || a.kind === "video") && a.localFilePath);

  let cloudUrl = lecture.audioUrl ?? null;
  if (audioAsset?.localFilePath && existsSync(audioAsset.localFilePath)) {
    const dest = path.join(getLectureMediaDir(params.lectureId), "clips", `${clipId}.opus`);
    const cutOk = await cutAudioClipOpus({
      sourcePath: audioAsset.localFilePath,
      destinationPath: dest,
      startMs: params.startMs,
      endMs: params.endMs,
    });
    if (cutOk) {
      cloudUrl = `/api/v1/lectures/${params.lectureId}/audio?clipId=${clipId}`;
    }
  }

  const clip: AudioClipManifest = {
    id: clipId,
    lectureId: params.lectureId,
    title: params.title.trim() || `Moment at ${formatTimestamp(params.startMs)}`,
    startMs: params.startMs,
    endMs: Math.max(params.startMs + 500, params.endMs),
    speakerId: params.speakerId ?? "speaker-1",
    transcript: params.transcript,
    localObjectKey: null,
    cloudUrl,
    checksum: `sha256:${createHash("sha256").update(`${clipId}:${params.startMs}`).digest("hex").slice(0, 16)}`,
    conceptIds: [],
    evidence: [
      {
        id: `clip-ev-${clipId}`,
        sourceType: "audio",
        sourceId: params.lectureId,
        label: `${formatTimestamp(params.startMs)}–${formatTimestamp(params.endMs)}`,
        startMs: params.startMs,
        endMs: params.endMs,
      },
    ],
  };

  await mutateStore((draft) => {
    const list = draft.clips[params.lectureId] ?? [];
    list.push(clip);
    draft.clips[params.lectureId] = list;
  });

  return clip;
}

export async function getInkPages(lectureId: string): Promise<InkPage[]> {
  const store = await readStore();
  return store.inkPages[lectureId] ?? [];
}

export async function saveInkPages(
  lectureId: string,
  pages: InkPage[],
): Promise<InkPage[]> {
  return mutateStore((draft) => {
    const now = new Date().toISOString();
    const normalized = pages.map((page, index) => ({
      ...page,
      workspaceId: draft.workspace.id,
      lectureId,
      pageNumber: index + 1,
      updatedAt: now,
    }));
    draft.inkPages[lectureId] = normalized;
    return normalized;
  });
}

export async function getTimeline(lectureId: string): Promise<TimelineEvent[] | null> {
  const store = await readStore();
  const lecture = store.lectures.find((l) => l.id === lectureId);
  if (!lecture) return null;

  const events: TimelineEvent[] = [];
  for (const seg of store.transcripts[lectureId] ?? []) {
    events.push({
      id: `tl-seg-${seg.id}`,
      lectureId,
      kind: "transcript",
      startMs: seg.startMs,
      endMs: seg.endMs,
      title: `${seg.speakerLabel}: ${(seg.focusedText ?? seg.correctedText).slice(0, 80)}`,
      payload: { turnKind: seg.turnKind, hasReconstruction: Boolean(seg.reconstruction) },
      evidence: seg.evidence,
    });
  }
  for (const clip of store.clips[lectureId] ?? []) {
    events.push({
      id: `tl-clip-${clip.id}`,
      lectureId,
      kind: "audio_clip",
      startMs: clip.startMs,
      endMs: clip.endMs,
      title: clip.title,
      payload: { clipId: clip.id },
      evidence: clip.evidence,
    });
  }
  for (const page of store.inkPages[lectureId] ?? []) {
    for (const stroke of page.strokes) {
      if (typeof stroke.lectureTimestampMs === "number") {
        events.push({
          id: `tl-ink-${stroke.id}`,
          lectureId,
          kind: "ink_note",
          startMs: stroke.lectureTimestampMs,
          title: `Handwritten stroke (Page ${page.pageNumber})`,
          payload: { pageNumber: page.pageNumber, strokeId: stroke.id },
          evidence: [],
        });
      }
    }
  }
  return events.sort((a, b) => a.startMs - b.startMs);
}

export async function getConceptGraph(courseId: string): Promise<{
  concepts: Concept[];
  edges: ConceptEdge[];
  mastery: MasteryState[];
}> {
  const store = await readStore();
  const concepts = store.concepts[courseId] ?? [];
  const edges = store.conceptEdges[courseId] ?? [];
  const mastery = concepts.map(
    (c) =>
      store.mastery[c.id] ?? {
        conceptId: c.id,
        label: c.label,
        mastery: c.mastery ?? 0.5,
        confidence: 0.5,
        lastReviewedAt: null,
        dueAt: null,
        prerequisiteGapIds: [],
        commonErrors: [],
      },
  );
  return { concepts, edges, mastery };
}

export async function getStudyQueue(courseId?: string): Promise<{
  dueMastery: MasteryState[];
  flashcards: Flashcard[];
  exercises: Array<Exercise & { lectureId: string; lectureTitle: string }>;
  recentEvents: StudyEventRecord[];
}> {
  const store = await readStore();
  const targetCourseIds = courseId
    ? [courseId]
    : store.courses.map((c) => c.id);

  const concepts = targetCourseIds.flatMap((cid) => store.concepts[cid] ?? []);
  const nowMs = Date.now();
  const dueMastery = concepts
    .map(
      (c) =>
        store.mastery[c.id] ?? {
          conceptId: c.id,
          label: c.label,
          mastery: c.mastery ?? 0.5,
          confidence: 0.5,
          lastReviewedAt: null,
          dueAt: null,
          prerequisiteGapIds: [],
          commonErrors: [],
        },
    )
    .sort((a, b) => {
      const aDue = a.dueAt ? Date.parse(a.dueAt) <= nowMs : true;
      const bDue = b.dueAt ? Date.parse(b.dueAt) <= nowMs : true;
      if (aDue !== bDue) return aDue ? -1 : 1;
      return a.mastery - b.mastery;
    });

  const flashcards = targetCourseIds.flatMap((cid) => store.flashcards[cid] ?? []);
  const exercises = store.lectures
    .filter((l) => targetCourseIds.includes(l.courseId))
    .flatMap((lecture) =>
      (store.notes[lecture.id]?.exercises ?? []).map((ex) => ({
        ...ex,
        lectureId: lecture.id,
        lectureTitle: lecture.title,
      })),
    );

  const recentEvents = courseId
    ? store.studyEvents.filter((e) => e.courseId === courseId).slice(0, 20)
    : store.studyEvents.slice(0, 20);

  return { dueMastery, flashcards, exercises, recentEvents };
}

export async function recordStudyReview(review: StudyReviewRequest) {
  return mutateStore((draft) => applyStudyReview(draft, review));
}

export async function answerQuery(request: QueryRequest): Promise<QueryResponse> {
  const store = await readStore();
  return composeGroundedQueryResponse(store, request);
}
