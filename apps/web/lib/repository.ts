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
  TranscriptRevision,
  TranscriptSegment,
  TranscriptView,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import { del, put } from "@vercel/blob";

import { hashPassword, verifyPassword } from "./auth/password";
import {
  DEFAULT_LOCAL_WORKSPACE_ID,
  resolveRequestSession,
} from "./auth/server-session";
import { isTrustedWorkspaceBlobUrl } from "./blob-url";
import {
  cutAudioClipOpus,
  processLocalLecture,
  runLectureProcessingPipeline,
} from "./ingestion";
import { applyStudyReview, composeGroundedQueryResponse } from "./search-and-study";
import {
  getLectureMediaDir,
  mutateStore,
  readLocalAuthUserStore,
  readStore,
  removeLectureMediaDir,
  saveLocalMediaAsset,
  toLectureSummary,
  writeLocalAuthUserStore,
} from "./store/local-store";
import {
  isPostgresCloudMode,
  pgAddSourceAsset,
  pgApplyStudyReview,
  pgClaimOrMergeWorkspace,
  pgCreateCourse,
  pgCreateLecture,
  pgDeleteCourse,
  pgDeleteLecture,
  pgFindUserByEmail,
  pgInsertSampleIntoWorkspace,
  pgReadWorkspaceStore,
  pgRegisterUserWithWorkspace,
  pgRemoveSourceAsset,
  pgSaveClips,
  pgSaveCourseFlashcards,
  pgSaveInkPages,
  pgSaveNotes,
  pgSaveProcessingResult,
  pgSetLectureProcessingState,
  pgUpdateCourse,
  pgUpdateLecture,
  pgSaveTranscriptSegments,
} from "./store/postgres-store";
import {
  buildSampleCourseBundle,
  type StoredLectureRecord,
  type StoredSourceAsset,
  type WorkspaceStoreData,
} from "./store/seed-data";

export function isBlobStorageEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

async function getTargetWorkspace(explicitWorkspaceId?: string) {
  if (explicitWorkspaceId) {
    return { workspaceId: explicitWorkspaceId, user: null };
  }
  const session = await resolveRequestSession();
  return { workspaceId: session.workspaceId, user: session.user };
}

async function loadWorkspaceStore(workspaceId: string): Promise<WorkspaceStoreData> {
  if (isPostgresCloudMode()) {
    return pgReadWorkspaceStore(workspaceId);
  }
  return readStore(workspaceId);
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
  mode: "postgres" | "local";
  blobEnabled: boolean;
  user: {
    id: string;
    email: string | null;
    displayName: string | null;
  } | null;
  workspace: { id: string; name: string };
  courses: Course[];
  lectures: LectureSummary[];
  activeCourseId: string;
  activeLectureId: string | null;
  activeLectureDetail: LectureDetailBundle | null;
  dueStudyCount: number;
};

function buildBundleFromStore(
  store: WorkspaceStoreData,
  lectureId: string,
): LectureDetailBundle | null {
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
            paperTemplate: "cornell" as const,
            strokes: [],
            updatedAt: new Date().toISOString(),
          },
        ];

  const sanitizedLecture: StoredLectureRecord = {
    ...lecture,
    sourceAssets: lecture.sourceAssets.map((asset) => ({
      ...asset,
      localFilePath: null,
    })),
  };

  return {
    lecture: sanitizedLecture,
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

export async function getWorkspaceBootstrap(
  requestedLectureId?: string,
  explicitWorkspaceId?: string,
): Promise<WorkspaceBootstrapData> {
  const { workspaceId, user } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  const summaries = store.lectures.map(toLectureSummary);

  const chosenLecture =
    (requestedLectureId
      ? store.lectures.find((l) => l.id === requestedLectureId)
      : undefined) ??
    store.lectures.find((l) => l.status === "ready") ??
    store.lectures[0] ??
    null;

  const activeCourseId = chosenLecture?.courseId ?? store.courses[0]?.id ?? "";

  const nowMs = Date.now();
  const dueStudyCount = Object.values(store.mastery).filter((m) => {
    if (m.mastery < 0.7) return true;
    return m.dueAt ? Date.parse(m.dueAt) <= nowMs : false;
  }).length;

  const activeLectureDetail = chosenLecture
    ? buildBundleFromStore(store, chosenLecture.id)
    : null;

  return {
    mode: isPostgresCloudMode() ? "postgres" : "local",
    blobEnabled: isBlobStorageEnabled(),
    user,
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
  explicitWorkspaceId?: string,
): Promise<LectureDetailBundle | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return buildBundleFromStore(store, lectureId);
}

export async function listCourses(explicitWorkspaceId?: string): Promise<Course[]> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return store.courses;
}

export async function createCourse(
  input: {
    title: string;
    code?: string | null | undefined;
    term?: string | null | undefined;
    description?: string | undefined;
  },
  explicitWorkspaceId?: string,
): Promise<Course> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const course: Course = {
    id: `course-${crypto.randomUUID().slice(0, 8)}`,
    workspaceId,
    title: input.title.trim(),
    code: input.code?.trim() || null,
    term: input.term?.trim() || null,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
  };

  if (isPostgresCloudMode()) {
    return pgCreateCourse(workspaceId, course);
  }

  return mutateStore((draft) => {
    draft.courses.push(course);
    draft.concepts[course.id] = [];
    draft.conceptEdges[course.id] = [];
    draft.flashcards[course.id] = [];
    return course;
  }, workspaceId);
}

export async function updateCourse(
  courseId: string,
  patch: {
    title?: string | undefined;
    code?: string | null | undefined;
    term?: string | null | undefined;
    description?: string | undefined;
  },
  explicitWorkspaceId?: string,
): Promise<Course | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    return pgUpdateCourse(workspaceId, courseId, {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.code !== undefined ? { code: patch.code } : {}),
      ...(patch.term !== undefined ? { term: patch.term } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
    });
  }

  return mutateStore((draft) => {
    const course = draft.courses.find((c) => c.id === courseId);
    if (!course) return null;
    if (patch.title?.trim()) course.title = patch.title.trim();
    if (patch.code !== undefined) course.code = patch.code?.trim() || null;
    if (patch.term !== undefined) course.term = patch.term?.trim() || null;
    if (patch.description !== undefined) {
      if (patch.description.trim()) course.description = patch.description.trim();
      else delete course.description;
    }
    return course;
  }, workspaceId);
}

export async function deleteCourse(
  courseId: string,
  explicitWorkspaceId?: string,
): Promise<boolean> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    const store = await pgReadWorkspaceStore(workspaceId);
    const lectureIds = store.lectures
      .filter((l) => l.courseId === courseId)
      .map((l) => l.id);
    const blobUrls = store.lectures
      .filter((l) => l.courseId === courseId)
      .flatMap((l) => l.sourceAssets)
      .map((a) => a.publicUrl)
      .filter((u): u is string => isTrustedWorkspaceBlobUrl(u, workspaceId));
    const deleted = await pgDeleteCourse(workspaceId, courseId);
    if (deleted && isBlobStorageEnabled() && blobUrls.length > 0) {
      await del(blobUrls).catch(() => {});
    }
    for (const lid of lectureIds) {
      await removeLectureMediaDir(lid).catch(() => {});
    }
    return deleted;
  }

  const deletedLectureIds: string[] = [];
  const removed = await mutateStore((draft) => {
    const idx = draft.courses.findIndex((c) => c.id === courseId);
    if (idx === -1) return false;
    draft.courses.splice(idx, 1);
    const remainingLectures: StoredLectureRecord[] = [];
    for (const lec of draft.lectures) {
      if (lec.courseId === courseId) {
        deletedLectureIds.push(lec.id);
        delete draft.transcripts[lec.id];
        delete draft.notes[lec.id];
        delete draft.clips[lec.id];
        delete draft.inkPages[lec.id];
      } else {
        remainingLectures.push(lec);
      }
    }
    draft.lectures = remainingLectures;
    delete draft.concepts[courseId];
    delete draft.conceptEdges[courseId];
    delete draft.flashcards[courseId];
    return true;
  }, workspaceId);

  for (const lid of deletedLectureIds) {
    await removeLectureMediaDir(lid);
  }
  return removed;
}

export async function listLectures(
  courseId?: string,
  explicitWorkspaceId?: string,
): Promise<LectureSummary[]> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  const filtered = courseId
    ? store.lectures.filter((l) => l.courseId === courseId)
    : store.lectures;
  return filtered.map(toLectureSummary);
}

export async function getLecture(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<LectureSummary | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  const found = store.lectures.find((l) => l.id === lectureId);
  return found ? toLectureSummary(found) : null;
}

export async function getLectureRecord(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<StoredLectureRecord | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return store.lectures.find((l) => l.id === lectureId) ?? null;
}

export async function createLecture(
  input: {
    courseId: string;
    title: string;
    occurredAt?: string | undefined;
    rawTranscriptInput?: string | undefined;
  },
  explicitWorkspaceId?: string,
): Promise<StoredLectureRecord> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const now = new Date().toISOString();
  const id = `lecture-${crypto.randomUUID().slice(0, 8)}`;

  const record: StoredLectureRecord = {
    id,
    workspaceId,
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

  const initialPages: InkPage[] = [
    {
      id: `ink-page-${id}-1`,
      workspaceId,
      lectureId: id,
      pageNumber: 1,
      paperTemplate: "cornell",
      strokes: [],
      updatedAt: now,
    },
  ];

  if (isPostgresCloudMode()) {
    return pgCreateLecture(workspaceId, record, initialPages);
  }

  return mutateStore((draft) => {
    if (!draft.courses.some((c) => c.id === input.courseId)) {
      throw new Error("Course not found");
    }
    draft.lectures.unshift(record);
    draft.inkPages[id] = initialPages;
    return record;
  }, workspaceId);
}

export async function updateLecture(
  lectureId: string,
  patch: {
    title?: string | undefined;
    rawTranscriptInput?: string | undefined;
    durationMs?: number | undefined;
  },
  explicitWorkspaceId?: string,
): Promise<StoredLectureRecord | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    return pgUpdateLecture(workspaceId, lectureId, patch);
  }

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
    if (typeof patch.durationMs === "number" && patch.durationMs > 0) {
      lecture.durationMs = Math.round(patch.durationMs);
    }
    lecture.updatedAt = new Date().toISOString();
    return lecture;
  }, workspaceId);
}

export async function deleteLecture(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<boolean> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);

  if (isPostgresCloudMode()) {
    const { deleted, deletedAssetUrls } = await pgDeleteLecture(workspaceId, lectureId);
    const trustedBlobUrls = deletedAssetUrls.filter((u) =>
      isTrustedWorkspaceBlobUrl(u, workspaceId, lectureId),
    );
    if (deleted && isBlobStorageEnabled() && trustedBlobUrls.length > 0) {
      await del(trustedBlobUrls).catch(() => {});
    }
    if (deleted) await removeLectureMediaDir(lectureId).catch(() => {});
    return deleted;
  }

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
  }, workspaceId);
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
  durationMs?: number | undefined;
  workspaceId?: string | undefined;
}): Promise<{ assetId: string; audioUrl: string | null }> {
  const { workspaceId } = await getTargetWorkspace(params.workspaceId);
  const assetId = `asset-${crypto.randomUUID().slice(0, 8)}`;
  const sha256 = createHash("sha256").update(params.bytes).digest("hex");
  const lower = params.fileName.toLowerCase();

  const kind: StoredSourceAsset["kind"] =
    params.mimeType.startsWith("video/")
      ? "video"
      : params.mimeType.startsWith("audio/") ||
          /\.(opus|ogg|mp3|wav|m4a|webm|aac|flac)$/.test(lower)
        ? "audio"
        : /\.(vtt|srt|txt|md)$/.test(lower) || params.mimeType.startsWith("text/")
          ? "transcript"
          : "document";

  let asset: StoredSourceAsset;
  if (isBlobStorageEnabled() && (kind === "audio" || kind === "video")) {
    const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]+/g, "-");
    const pathname = `workspaces/${workspaceId}/${params.lectureId}/${assetId}-${safeName}`;
    const blob = await put(pathname, Buffer.from(params.bytes), {
      access: "public",
      addRandomSuffix: true,
      contentType: params.mimeType || "application/octet-stream",
    });
    asset = {
      id: assetId,
      lectureId: params.lectureId,
      kind,
      fileName: params.fileName,
      mimeType: params.mimeType || "application/octet-stream",
      byteSize: params.bytes.byteLength,
      sha256,
      localFilePath: null,
      publicUrl: blob.url,
      createdAt: new Date().toISOString(),
    };
  } else if (isPostgresCloudMode()) {
    const textContent =
      kind === "transcript" ? Buffer.from(params.bytes).toString("utf8") : null;
    asset = {
      id: assetId,
      lectureId: params.lectureId,
      kind,
      fileName: params.fileName,
      mimeType: params.mimeType || "application/octet-stream",
      byteSize: params.bytes.byteLength,
      sha256,
      localFilePath: null,
      publicUrl: null,
      ...(textContent !== null ? { textContent } : {}),
      createdAt: new Date().toISOString(),
    };
  } else {
    asset = await saveLocalMediaAsset({
      lectureId: params.lectureId,
      assetId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      bytes: params.bytes,
      sha256,
    });
  }

  if (isPostgresCloudMode()) {
    const ok = await pgAddSourceAsset(workspaceId, params.lectureId, asset, params.durationMs);
    if (!ok) throw new Error("Lecture not found");
    return { assetId: asset.id, audioUrl: asset.publicUrl };
  }

  await mutateStore((draft) => {
    const lecture = draft.lectures.find((l) => l.id === params.lectureId);
    if (!lecture) throw new Error("Lecture not found");
    lecture.sourceAssets.push(asset);
    if (asset.publicUrl) {
      lecture.audioUrl = asset.publicUrl;
    }
    if (params.durationMs && params.durationMs > 0) {
      lecture.durationMs = Math.max(1000, Math.round(params.durationMs));
    }
    lecture.updatedAt = new Date().toISOString();
  }, workspaceId);

  return { assetId: asset.id, audioUrl: asset.publicUrl };
}

export async function registerRemoteBlobAssetForLecture(params: {
  lectureId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  url: string;
  durationMs?: number | undefined;
  workspaceId?: string | undefined;
}): Promise<StoredSourceAsset> {
  const { workspaceId } = await getTargetWorkspace(params.workspaceId);
  if (!isTrustedWorkspaceBlobUrl(params.url, workspaceId, params.lectureId)) {
    throw new Error("Untrusted remote asset URL");
  }
  const assetId = `asset-${crypto.randomUUID().slice(0, 8)}`;
  const lower = params.fileName.toLowerCase();
  const kind: StoredSourceAsset["kind"] =
    params.mimeType.startsWith("video/")
      ? "video"
      : params.mimeType.startsWith("audio/") ||
          /\.(opus|ogg|mp3|wav|m4a|webm|aac|flac)$/.test(lower)
        ? "audio"
        : /\.(vtt|srt|txt|md)$/.test(lower) || params.mimeType.startsWith("text/")
          ? "transcript"
          : "document";

  let textContent: string | null = null;
  if (kind === "transcript") {
    try {
      const res = await fetch(params.url);
      if (res.ok) textContent = await res.text();
    } catch {
      textContent = null;
    }
  }

  const asset: StoredSourceAsset = {
    id: assetId,
    lectureId: params.lectureId,
    kind,
    fileName: params.fileName,
    mimeType: params.mimeType || "application/octet-stream",
    byteSize: params.byteSize,
    sha256: createHash("sha256").update(params.url).digest("hex"),
    localFilePath: null,
    publicUrl: params.url,
    ...(textContent !== null ? { textContent } : {}),
    createdAt: new Date().toISOString(),
  };

  if (isPostgresCloudMode()) {
    const ok = await pgAddSourceAsset(workspaceId, params.lectureId, asset, params.durationMs);
    if (!ok) throw new Error("Lecture not found");
    return asset;
  }

  await mutateStore((draft) => {
    const lecture = draft.lectures.find((l) => l.id === params.lectureId);
    if (!lecture) throw new Error("Lecture not found");
    lecture.sourceAssets.push(asset);
    if (kind === "audio" || kind === "video") {
      lecture.audioUrl = asset.publicUrl;
    }
    if (params.durationMs && params.durationMs > 0) {
      lecture.durationMs = Math.max(1000, Math.round(params.durationMs));
    }
    lecture.updatedAt = new Date().toISOString();
  }, workspaceId);

  return asset;
}

export async function removeSourceAssetFromLecture(params: {
  lectureId: string;
  assetId: string;
  workspaceId?: string | undefined;
}): Promise<boolean> {
  const { workspaceId } = await getTargetWorkspace(params.workspaceId);

  if (isPostgresCloudMode()) {
    const { removedAsset } = await pgRemoveSourceAsset(
      workspaceId,
      params.lectureId,
      params.assetId,
    );
    if (!removedAsset) return false;
    if (
      isBlobStorageEnabled() &&
      removedAsset.publicUrl &&
      isTrustedWorkspaceBlobUrl(removedAsset.publicUrl, workspaceId, params.lectureId)
    ) {
      await del(removedAsset.publicUrl).catch(() => {});
    }
    return true;
  }

  let blobUrlToDelete: string | null = null;
  const removed = await mutateStore((draft) => {
    const lecture = draft.lectures.find((l) => l.id === params.lectureId);
    if (!lecture) return false;
    const idx = lecture.sourceAssets.findIndex((a) => a.id === params.assetId);
    if (idx === -1) return false;
    const [asset] = lecture.sourceAssets.splice(idx, 1);
    if (
      asset?.publicUrl &&
      isTrustedWorkspaceBlobUrl(asset.publicUrl, workspaceId, params.lectureId)
    ) {
      blobUrlToDelete = asset.publicUrl;
    }
    const fallbackAudio = [...lecture.sourceAssets]
      .reverse()
      .find((a) => (a.kind === "audio" || a.kind === "video") && a.publicUrl);
    lecture.audioUrl = fallbackAudio?.publicUrl ?? null;
    lecture.updatedAt = new Date().toISOString();
    return true;
  }, workspaceId);

  if (removed && blobUrlToDelete && isBlobStorageEnabled()) {
    await del(blobUrlToDelete).catch(() => {});
  }
  return removed;
}

export async function resolveLectureAudioSource(params: {
  lectureId: string;
  assetId?: string | null;
  clipId?: string | null;
  workspaceId?: string | undefined;
}): Promise<{ filePath: string; mimeType: string } | null> {
  const { workspaceId } = await getTargetWorkspace(params.workspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  const lecture = store.lectures.find((l) => l.id === params.lectureId);
  if (!lecture) return null;

  if (params.clipId) {
    if (!/^[a-zA-Z0-9._-]+$/.test(params.clipId) || params.clipId.includes("..")) {
      return null;
    }
    const clips = store.clips[lecture.id] ?? [];
    if (!clips.some((clip) => clip.id === params.clipId)) {
      return null;
    }
    const clipsDir = path.resolve(getLectureMediaDir(lecture.id), "clips");
    const clipPath = path.resolve(clipsDir, `${params.clipId}.opus`);
    if (!clipPath.startsWith(`${clipsDir}${path.sep}`)) {
      return null;
    }
    if (existsSync(clipPath)) {
      return { filePath: clipPath, mimeType: "audio/ogg; codecs=opus" };
    }
  }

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

export async function triggerLectureProcessing(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<{
  status: "ready" | "failed";
  segmentCount: number;
  clipCount: number;
  conceptCount: number;
  error?: string;
}> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (!isPostgresCloudMode()) {
    return processLocalLecture(lectureId, workspaceId);
  }

  const storeSnapshot = await pgReadWorkspaceStore(workspaceId);
  const lecture = storeSnapshot.lectures.find((item) => item.id === lectureId);
  if (!lecture) {
    throw new Error("Lecture not found");
  }

  await pgSetLectureProcessingState(workspaceId, lectureId, {
    status: "processing",
    processingProgress: 0.25,
    processingStage: "transcribe",
    processingError: null,
  });

  try {
    const output = await runLectureProcessingPipeline({ storeSnapshot, lectureId });
    await pgSaveProcessingResult({
      workspaceId,
      courseId: lecture.courseId,
      lectureId,
      durationMs: output.durationMs,
      professorLabel: output.professorLabel,
      professorConfidence: output.professorConfidence,
      topicLabels: output.topicLabels,
      audioUrl: output.audioUrl,
      transcript: output.segments,
      notes: output.notes,
      clips: output.clips,
      concepts: output.mergedConcepts,
      conceptEdges: output.mergedEdges,
      flashcards: output.mergedFlashcards,
      newMastery: output.newMastery,
    });
    return {
      status: "ready",
      segmentCount: output.segments.length,
      clipCount: output.clips.length,
      conceptCount: output.extractedConceptCount,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    await pgSetLectureProcessingState(workspaceId, lectureId, {
      status: "failed",
      processingProgress: 0,
      processingStage: "failed",
      processingError: message,
    });
    return { status: "failed", segmentCount: 0, clipCount: 0, conceptCount: 0, error: message };
  }
}

export async function getTranscript(
  lectureId: string,
  view: TranscriptView,
  explicitWorkspaceId?: string,
): Promise<Array<TranscriptSegment & { displayText: string | null }> | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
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

export async function updateTranscriptSegment(
  params: {
    lectureId: string;
    segmentId: string;
    correctedText?: string | undefined;
    speakerLabel?: string | undefined;
  },
  explicitWorkspaceId?: string,
): Promise<TranscriptSegment | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const applyEdit = (segments: TranscriptSegment[]): TranscriptSegment | null => {
    const seg = segments.find((s) => s.id === params.segmentId);
    if (!seg) return null;
    const newRevisions: TranscriptRevision[] = [...seg.revisions];
    if (
      typeof params.correctedText === "string" &&
      params.correctedText.trim() &&
      params.correctedText.trim() !== seg.correctedText
    ) {
      const nextText = params.correctedText.trim();
      newRevisions.push({
        id: `rev-${seg.id}-edit-${newRevisions.length + 1}`,
        segmentId: seg.id,
        originalText: seg.correctedText,
        revisedText: nextText,
        reason: "terminology",
        confidence: 1,
        evidence: [
          {
            id: `rev-ev-${seg.id}-${Date.now()}`,
            sourceType: "transcript",
            sourceId: params.lectureId,
            label: `User correction · ${formatTimestamp(seg.startMs)}`,
            startMs: seg.startMs,
            endMs: seg.endMs,
          },
        ],
      });
      seg.correctedText = nextText;
      if (!seg.collapsedInFocusedView) seg.focusedText = nextText;
    }
    if (
      typeof params.speakerLabel === "string" &&
      params.speakerLabel.trim() &&
      params.speakerLabel.trim() !== seg.speakerLabel
    ) {
      const nextSpeaker = params.speakerLabel.trim();
      newRevisions.push({
        id: `rev-${seg.id}-spk-${newRevisions.length + 1}`,
        segmentId: seg.id,
        originalText: seg.speakerLabel,
        revisedText: nextSpeaker,
        reason: "speaker_context",
        confidence: 1,
        evidence: [
          {
            id: `rev-spk-ev-${seg.id}-${Date.now()}`,
            sourceType: "transcript",
            sourceId: params.lectureId,
            label: `Speaker attribution · ${formatTimestamp(seg.startMs)}`,
            startMs: seg.startMs,
            endMs: seg.endMs,
          },
        ],
      });
      seg.speakerLabel = nextSpeaker;
    }
    seg.revisions = newRevisions;
    return seg;
  };

  if (isPostgresCloudMode()) {
    const store = await pgReadWorkspaceStore(workspaceId);
    const segments = [...(store.transcripts[params.lectureId] ?? [])];
    const updated = applyEdit(segments);
    if (!updated) return null;
    await pgSaveTranscriptSegments(workspaceId, params.lectureId, segments);
    return updated;
  }

  return mutateStore((draft) => {
    const segments = draft.transcripts[params.lectureId];
    if (!segments) return null;
    return applyEdit(segments);
  }, workspaceId);
}

export async function getNotes(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<NoteDocument | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return store.notes[lectureId] ?? null;
}

export async function saveNotes(
  lectureId: string,
  document: NoteDocument,
  explicitWorkspaceId?: string,
): Promise<NoteDocument> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    const saved = await pgSaveNotes(workspaceId, lectureId, document);
    if (!saved) throw new Error("Lecture not found");
    return saved;
  }

  return mutateStore((draft) => {
    const nextDoc: NoteDocument = {
      ...document,
      lectureId,
      version: (draft.notes[lectureId]?.version ?? 0) + 1,
    };
    draft.notes[lectureId] = nextDoc;
    return nextDoc;
  }, workspaceId);
}

export async function getClips(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<AudioClipManifest[]> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return store.clips[lectureId] ?? [];
}

export async function createCustomClip(
  params: {
    lectureId: string;
    title: string;
    startMs: number;
    endMs: number;
    transcript: string;
    speakerId?: string | undefined;
  },
  explicitWorkspaceId?: string,
): Promise<AudioClipManifest> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  const lecture = store.lectures.find((l) => l.id === params.lectureId);
  if (!lecture) throw new Error("Lecture not found");

  const clipId = `clip-${crypto.randomUUID().slice(0, 8)}`;
  const audioAsset = [...lecture.sourceAssets]
    .reverse()
    .find((a) => (a.kind === "audio" || a.kind === "video") && (a.localFilePath || a.publicUrl));

  let cloudUrl = lecture.audioUrl ?? audioAsset?.publicUrl ?? null;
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
        label: `${formatTimestamp(params.startMs)}-${formatTimestamp(params.endMs)}`,
        startMs: params.startMs,
        endMs: params.endMs,
      },
    ],
  };

  if (isPostgresCloudMode()) {
    const nextClips = [...(store.clips[params.lectureId] ?? []), clip];
    await pgSaveClips(workspaceId, params.lectureId, nextClips);
    return clip;
  }

  await mutateStore((draft) => {
    const list = draft.clips[params.lectureId] ?? [];
    list.push(clip);
    draft.clips[params.lectureId] = list;
  }, workspaceId);

  return clip;
}

export async function deleteCustomClip(
  lectureId: string,
  clipId: string,
  explicitWorkspaceId?: string,
): Promise<boolean> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    const store = await pgReadWorkspaceStore(workspaceId);
    const clips = store.clips[lectureId] ?? [];
    const next = clips.filter((c) => c.id !== clipId);
    if (next.length === clips.length) return false;
    await pgSaveClips(workspaceId, lectureId, next);
    return true;
  }

  return mutateStore((draft) => {
    const clips = draft.clips[lectureId] ?? [];
    const next = clips.filter((c) => c.id !== clipId);
    if (next.length === clips.length) return false;
    draft.clips[lectureId] = next;
    return true;
  }, workspaceId);
}

export async function getInkPages(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<InkPage[]> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return store.inkPages[lectureId] ?? [];
}

export async function saveInkPages(
  lectureId: string,
  pages: InkPage[],
  explicitWorkspaceId?: string,
): Promise<InkPage[]> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    const saved = await pgSaveInkPages(workspaceId, lectureId, pages);
    if (!saved) throw new Error("Lecture not found");
    return saved;
  }

  return mutateStore((draft) => {
    if (!draft.lectures.some((l) => l.id === lectureId)) {
      throw new Error("Lecture not found");
    }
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
  }, workspaceId);
}

export async function getTimeline(
  lectureId: string,
  explicitWorkspaceId?: string,
): Promise<TimelineEvent[] | null> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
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

export async function getConceptGraph(
  courseId: string,
  explicitWorkspaceId?: string,
): Promise<{
  concepts: Concept[];
  edges: ConceptEdge[];
  mastery: MasteryState[];
}> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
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

export async function createCustomFlashcard(
  params: {
    courseId: string;
    lectureId?: string | null | undefined;
    conceptId?: string | null | undefined;
    kind: Flashcard["kind"];
    front: string;
    back: string;
  },
  explicitWorkspaceId?: string,
): Promise<Flashcard> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const card: Flashcard = {
    id: `fc-user-${crypto.randomUUID().slice(0, 8)}`,
    courseId: params.courseId,
    lectureId: params.lectureId ?? null,
    conceptId: params.conceptId ?? null,
    kind: params.kind,
    front: params.front.trim(),
    back: params.back.trim(),
    citations: [],
  };

  if (isPostgresCloudMode()) {
    const store = await pgReadWorkspaceStore(workspaceId);
    if (!store.courses.some((c) => c.id === params.courseId)) {
      throw new Error("Course not found");
    }
    const existing = store.flashcards[params.courseId] ?? [];
    const ok = await pgSaveCourseFlashcards(workspaceId, params.courseId, [card, ...existing]);
    if (!ok) throw new Error("Course not found");
    return card;
  }

  await mutateStore((draft) => {
    if (!draft.courses.some((c) => c.id === params.courseId)) {
      throw new Error("Course not found");
    }
    const list = draft.flashcards[params.courseId] ?? [];
    list.unshift(card);
    draft.flashcards[params.courseId] = list;
  }, workspaceId);

  return card;
}

export async function deleteCustomFlashcard(
  courseId: string,
  flashcardId: string,
  explicitWorkspaceId?: string,
): Promise<boolean> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    const store = await pgReadWorkspaceStore(workspaceId);
    const existing = store.flashcards[courseId] ?? [];
    const next = existing.filter((fc) => fc.id !== flashcardId);
    if (next.length === existing.length) return false;
    await pgSaveCourseFlashcards(workspaceId, courseId, next);
    return true;
  }

  return mutateStore((draft) => {
    const existing = draft.flashcards[courseId] ?? [];
    const next = existing.filter((fc) => fc.id !== flashcardId);
    if (next.length === existing.length) return false;
    draft.flashcards[courseId] = next;
    return true;
  }, workspaceId);
}

export async function getStudyQueue(
  courseId?: string,
  explicitWorkspaceId?: string,
): Promise<{
  dueMastery: MasteryState[];
  flashcards: Flashcard[];
  exercises: Array<Exercise & { lectureId: string; lectureTitle: string }>;
  recentEvents: StudyEventRecord[];
}> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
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

export async function recordStudyReview(
  review: StudyReviewRequest,
  explicitWorkspaceId?: string,
) {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  if (isPostgresCloudMode()) {
    const draft = await pgReadWorkspaceStore(workspaceId);
    const result = applyStudyReview(draft, review);
    const courseConcepts = draft.concepts[review.courseId] ?? [];
    const allCourseMastery = courseConcepts
      .map((c) => draft.mastery[c.id])
      .filter((m): m is MasteryState => Boolean(m));
    await pgApplyStudyReview({
      workspaceId,
      updatedMastery: result.updatedMastery,
      allCourseMastery,
      event: result.event,
    });
    return result;
  }

  return mutateStore((draft) => applyStudyReview(draft, review), workspaceId);
}

export async function answerQuery(
  request: QueryRequest,
  explicitWorkspaceId?: string,
): Promise<QueryResponse> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);
  const store = await loadWorkspaceStore(workspaceId);
  return composeGroundedQueryResponse(store, request);
}

export async function loadSampleLectureIntoWorkspace(
  explicitWorkspaceId?: string,
): Promise<{ courseId: string; lectureId: string }> {
  const { workspaceId } = await getTargetWorkspace(explicitWorkspaceId);

  if (isPostgresCloudMode()) {
    return pgInsertSampleIntoWorkspace(workspaceId);
  }

  const sample = buildSampleCourseBundle(workspaceId);
  const lecture = sample.lectures[0]!;
  await mutateStore((draft) => {
    if (!draft.courses.some((c) => c.id === sample.course.id)) {
      draft.courses.push(sample.course);
    }
    if (!draft.lectures.some((l) => l.id === lecture.id)) {
      draft.lectures.unshift(lecture);
    }
    draft.transcripts[lecture.id] = sample.transcripts[lecture.id] ?? [];
    draft.notes[lecture.id] = sample.notes[lecture.id]!;
    draft.clips[lecture.id] = sample.clips[lecture.id] ?? [];
    draft.inkPages[lecture.id] = sample.inkPages[lecture.id] ?? [];
    draft.concepts[sample.course.id] = sample.concepts;
    draft.conceptEdges[sample.course.id] = sample.conceptEdges;
    draft.flashcards[sample.course.id] = sample.flashcards;
    for (const [cid, state] of Object.entries(sample.mastery)) {
      if (!draft.mastery[cid]) draft.mastery[cid] = state;
    }
  }, workspaceId);

  return { courseId: sample.course.id, lectureId: lecture.id };
}

export async function registerUserAccount(params: {
  email: string;
  password: string;
  displayName: string;
  currentWorkspaceId?: string;
}): Promise<{ userId: string; email: string; displayName: string; workspaceId: string }> {
  const workspaceId = params.currentWorkspaceId || (await getTargetWorkspace()).workspaceId;
  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim();
  const passwordHash = await hashPassword(params.password);
  const userId = `user-${crypto.randomUUID().slice(0, 12)}`;

  if (isPostgresCloudMode()) {
    const existing = await pgFindUserByEmail(email);
    if (existing) {
      throw new Error("An account with this email already exists.");
    }
    const claimedWorkspaceId = await pgRegisterUserWithWorkspace({
      userId,
      email,
      displayName,
      passwordHash,
      workspaceId,
    });
    return { userId, email, displayName, workspaceId: claimedWorkspaceId };
  }

  const authStore = await readLocalAuthUserStore();
  if (authStore.users.some((u) => u.email === email)) {
    throw new Error("An account with this email already exists.");
  }
  const effectiveWs =
    workspaceId === DEFAULT_LOCAL_WORKSPACE_ID ||
    authStore.users.some((u) => u.workspaceId === workspaceId)
      ? `ws-${crypto.randomUUID()}`
      : workspaceId;
  authStore.users.push({
    id: userId,
    email,
    displayName,
    passwordHash,
    workspaceId: effectiveWs,
  });
  await writeLocalAuthUserStore(authStore);
  return { userId, email, displayName, workspaceId: effectiveWs };
}

export async function loginUserAccount(params: {
  email: string;
  password: string;
  currentWorkspaceId?: string;
}): Promise<{ userId: string; email: string; displayName: string; workspaceId: string }> {
  const currentWorkspaceId =
    params.currentWorkspaceId || (await getTargetWorkspace()).workspaceId;
  const email = params.email.trim().toLowerCase();

  if (isPostgresCloudMode()) {
    const user = await pgFindUserByEmail(email);
    if (!user || !(await verifyPassword(params.password, user.passwordHash))) {
      throw new Error("Invalid email or password.");
    }
    const workspaceId = await pgClaimOrMergeWorkspace({
      userId: user.id,
      currentGuestWorkspaceId: currentWorkspaceId,
      existingUserWorkspaceId: user.workspaceId,
    });
    return {
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      workspaceId,
    };
  }

  const authStore = await readLocalAuthUserStore();
  const user = authStore.users.find((u) => u.email === email);
  if (!user || !(await verifyPassword(params.password, user.passwordHash))) {
    throw new Error("Invalid email or password.");
  }
  return {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    workspaceId: user.workspaceId,
  };
}
