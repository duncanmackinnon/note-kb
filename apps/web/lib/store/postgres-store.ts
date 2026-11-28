import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type {
  AudioClipManifest,
  Concept,
  ConceptEdge,
  Course,
  Flashcard,
  InkPage,
  MasteryState,
  NoteDocument,
  StudyEventRecord,
  TranscriptSegment,
} from "@note-kb/contracts";

import {
  buildSampleCourseBundle,
  type StoredLectureRecord,
  type StoredSourceAsset,
  type WorkspaceStoreData,
} from "./seed-data";

export function isPostgresCloudMode(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

type SqlClient = NeonQueryFunction<false, false>;

let cachedSql: SqlClient | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function getSql(): SqlClient {
  if (!cachedSql) {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) {
      throw new Error("DATABASE_URL is not configured");
    }
    cachedSql = neon(url);
  }
  return cachedSql;
}

export async function ensurePostgresSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_workspaces (
          id TEXT PRIMARY KEY,
          owner_user_id TEXT REFERENCES nkb_users(id) ON DELETE SET NULL,
          name TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_courses (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL REFERENCES nkb_workspaces(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          code TEXT,
          term TEXT,
          description TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_lectures (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL REFERENCES nkb_workspaces(id) ON DELETE CASCADE,
          course_id TEXT NOT NULL REFERENCES nkb_courses(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          occurred_at TIMESTAMPTZ NOT NULL,
          duration_ms INTEGER NOT NULL,
          status TEXT NOT NULL,
          processing_progress REAL NOT NULL DEFAULT 0,
          processing_stage TEXT,
          processing_error TEXT,
          professor_label TEXT,
          professor_confidence REAL,
          topic_labels JSONB NOT NULL DEFAULT '[]'::jsonb,
          audio_url TEXT,
          raw_transcript_input TEXT,
          source_assets JSONB NOT NULL DEFAULT '[]'::jsonb,
          transcript JSONB NOT NULL DEFAULT '[]'::jsonb,
          notes JSONB,
          clips JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_ink_pages (
          lecture_id TEXT PRIMARY KEY REFERENCES nkb_lectures(id) ON DELETE CASCADE,
          workspace_id TEXT NOT NULL,
          pages JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_course_knowledge (
          course_id TEXT PRIMARY KEY REFERENCES nkb_courses(id) ON DELETE CASCADE,
          workspace_id TEXT NOT NULL,
          concepts JSONB NOT NULL DEFAULT '[]'::jsonb,
          concept_edges JSONB NOT NULL DEFAULT '[]'::jsonb,
          flashcards JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_mastery (
          workspace_id TEXT NOT NULL,
          concept_id TEXT NOT NULL,
          state JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (workspace_id, concept_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS nkb_study_events (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          course_id TEXT NOT NULL,
          lecture_id TEXT,
          event JSONB NOT NULL,
          occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_nkb_courses_ws ON nkb_courses (workspace_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_nkb_lectures_ws_course ON nkb_lectures (workspace_id, course_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_nkb_study_events_ws ON nkb_study_events (workspace_id, occurred_at DESC)`;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function pgEnsureWorkspace(
  workspaceId: string,
  name = "Personal Study Notebook",
): Promise<{ id: string; name: string }> {
  await ensurePostgresSchema();
  const sql = getSql();
  await sql`
    INSERT INTO nkb_workspaces (id, name)
    VALUES (${workspaceId}, ${name})
    ON CONFLICT (id) DO NOTHING
  `;
  const rows = await sql`
    SELECT id, name FROM nkb_workspaces WHERE id = ${workspaceId} LIMIT 1
  `;
  const row = rows[0] as { id: string; name: string } | undefined;
  return row ?? { id: workspaceId, name };
}

function asJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function asJsonObject<T>(val: unknown): T | null {
  if (!val) return null;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return null;
    }
  }
  return val as T;
}

function rowToLectureBundle(row: Record<string, unknown>): {
  record: StoredLectureRecord;
  transcript: TranscriptSegment[];
  notes: NoteDocument | null;
  clips: AudioClipManifest[];
} {
  const transcript = asJsonArray<TranscriptSegment>(row.transcript);
  const notes = asJsonObject<NoteDocument>(row.notes);
  const clips = asJsonArray<AudioClipManifest>(row.clips);
  const sourceAssets = asJsonArray<StoredSourceAsset>(row.source_assets);
  const topicLabels = asJsonArray<string>(row.topic_labels);

  const occurredAt =
    row.occurred_at instanceof Date
      ? row.occurred_at.toISOString()
      : String(row.occurred_at ?? new Date().toISOString());
  const createdAt =
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : String(row.created_at ?? occurredAt);
  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at ?? occurredAt);

  const record: StoredLectureRecord = {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    courseId: String(row.course_id),
    title: String(row.title),
    occurredAt,
    durationMs: Number(row.duration_ms ?? 1000),
    status: String(row.status ?? "draft") as StoredLectureRecord["status"],
    processingProgress: Number(row.processing_progress ?? 0),
    professorLabel: row.professor_label ? String(row.professor_label) : null,
    professorConfidence:
      typeof row.professor_confidence === "number" ? row.professor_confidence : null,
    topicLabels,
    audioUrl: row.audio_url ? String(row.audio_url) : null,
    transcriptSegmentCount: transcript.length,
    sourceAssets,
    ...(typeof row.raw_transcript_input === "string"
      ? { rawTranscriptInput: row.raw_transcript_input }
      : {}),
    processingStage: row.processing_stage ? String(row.processing_stage) : null,
    processingError: row.processing_error ? String(row.processing_error) : null,
    createdAt,
    updatedAt,
  };

  return { record, transcript, notes, clips };
}

export async function pgReadWorkspaceStore(
  workspaceId: string,
): Promise<WorkspaceStoreData> {
  const workspace = await pgEnsureWorkspace(workspaceId);
  const sql = getSql();

  const [courseRows, lectureRows, inkRows, knowledgeRows, masteryRows, eventRows] =
    await Promise.all([
      sql`SELECT id, workspace_id, title, code, term, description FROM nkb_courses WHERE workspace_id = ${workspaceId} ORDER BY created_at ASC`,
      sql`SELECT * FROM nkb_lectures WHERE workspace_id = ${workspaceId} ORDER BY created_at DESC`,
      sql`SELECT lecture_id, pages FROM nkb_ink_pages WHERE workspace_id = ${workspaceId}`,
      sql`SELECT course_id, concepts, concept_edges, flashcards FROM nkb_course_knowledge WHERE workspace_id = ${workspaceId}`,
      sql`SELECT concept_id, state FROM nkb_mastery WHERE workspace_id = ${workspaceId}`,
      sql`SELECT event FROM nkb_study_events WHERE workspace_id = ${workspaceId} ORDER BY occurred_at DESC LIMIT 200`,
    ]);

  const courses: Course[] = courseRows.map((row) => ({
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    title: String(row.title),
    code: row.code ? String(row.code) : null,
    term: row.term ? String(row.term) : null,
    ...(row.description ? { description: String(row.description) } : {}),
  }));

  const lectures: StoredLectureRecord[] = [];
  const transcripts: Record<string, TranscriptSegment[]> = {};
  const notes: Record<string, NoteDocument> = {};
  const clips: Record<string, AudioClipManifest[]> = {};

  for (const row of lectureRows) {
    const mapped = rowToLectureBundle(row as Record<string, unknown>);
    lectures.push(mapped.record);
    transcripts[mapped.record.id] = mapped.transcript;
    if (mapped.notes) notes[mapped.record.id] = mapped.notes;
    clips[mapped.record.id] = mapped.clips;
  }

  const inkPages: Record<string, InkPage[]> = {};
  for (const row of inkRows) {
    inkPages[String(row.lecture_id)] = asJsonArray<InkPage>(row.pages);
  }

  const concepts: Record<string, Concept[]> = {};
  const conceptEdges: Record<string, ConceptEdge[]> = {};
  const flashcards: Record<string, Flashcard[]> = {};
  for (const row of knowledgeRows) {
    const cid = String(row.course_id);
    concepts[cid] = asJsonArray<Concept>(row.concepts);
    conceptEdges[cid] = asJsonArray<ConceptEdge>(row.concept_edges);
    flashcards[cid] = asJsonArray<Flashcard>(row.flashcards);
  }

  const mastery: Record<string, MasteryState> = {};
  for (const row of masteryRows) {
    const state = asJsonObject<MasteryState>(row.state);
    if (state) mastery[String(row.concept_id)] = state;
  }

  const studyEvents: StudyEventRecord[] = [];
  for (const row of eventRows) {
    const ev = asJsonObject<StudyEventRecord>(row.event);
    if (ev) studyEvents.push(ev);
  }

  return {
    workspace,
    courses,
    lectures,
    transcripts,
    notes,
    clips,
    inkPages,
    concepts,
    conceptEdges,
    flashcards,
    mastery,
    studyEvents,
  };
}

export async function pgCreateCourse(
  workspaceId: string,
  course: Course,
): Promise<Course> {
  await pgEnsureWorkspace(workspaceId);
  const sql = getSql();
  await sql`
    INSERT INTO nkb_courses (id, workspace_id, title, code, term, description)
    VALUES (${course.id}, ${workspaceId}, ${course.title}, ${course.code}, ${course.term}, ${course.description ?? null})
  `;
  await sql`
    INSERT INTO nkb_course_knowledge (course_id, workspace_id, concepts, concept_edges, flashcards)
    VALUES (${course.id}, ${workspaceId}, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb)
    ON CONFLICT (course_id) DO NOTHING
  `;
  return course;
}

export async function pgUpdateCourse(
  workspaceId: string,
  courseId: string,
  patch: { title?: string; code?: string | null; term?: string | null; description?: string },
): Promise<Course | null> {
  await ensurePostgresSchema();
  const sql = getSql();
  const existing = await sql`
    SELECT id, workspace_id, title, code, term, description
    FROM nkb_courses
    WHERE id = ${courseId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  const current = existing[0];
  if (!current) return null;

  const nextTitle = patch.title?.trim() || String(current.title);
  const nextCode = patch.code !== undefined ? patch.code : (current.code ? String(current.code) : null);
  const nextTerm = patch.term !== undefined ? patch.term : (current.term ? String(current.term) : null);
  const nextDesc =
    patch.description !== undefined
      ? patch.description
      : current.description
        ? String(current.description)
        : null;

  await sql`
    UPDATE nkb_courses
    SET title = ${nextTitle}, code = ${nextCode}, term = ${nextTerm}, description = ${nextDesc}
    WHERE id = ${courseId} AND workspace_id = ${workspaceId}
  `;

  return {
    id: courseId,
    workspaceId,
    title: nextTitle,
    code: nextCode,
    term: nextTerm,
    ...(nextDesc ? { description: nextDesc } : {}),
  };
}

export async function pgDeleteCourse(
  workspaceId: string,
  courseId: string,
): Promise<boolean> {
  await ensurePostgresSchema();
  const sql = getSql();
  const deleted = await sql`
    DELETE FROM nkb_courses
    WHERE id = ${courseId} AND workspace_id = ${workspaceId}
    RETURNING id
  `;
  return deleted.length > 0;
}

export async function pgCreateLecture(
  workspaceId: string,
  record: StoredLectureRecord,
  initialPages: InkPage[],
): Promise<StoredLectureRecord> {
  await pgEnsureWorkspace(workspaceId);
  const sql = getSql();
  const courseRows = await sql`
    SELECT 1 FROM nkb_courses WHERE id = ${record.courseId} AND workspace_id = ${workspaceId} LIMIT 1
  `;
  if (courseRows.length === 0) {
    throw new Error("Course not found");
  }
  await sql`
    INSERT INTO nkb_lectures (
      id, workspace_id, course_id, title, occurred_at, duration_ms, status,
      processing_progress, processing_stage, processing_error, professor_label,
      professor_confidence, topic_labels, audio_url, raw_transcript_input,
      source_assets, transcript, notes, clips, created_at, updated_at
    )
    VALUES (
      ${record.id}, ${workspaceId}, ${record.courseId}, ${record.title},
      ${record.occurredAt}, ${record.durationMs}, ${record.status},
      ${record.processingProgress}, ${record.processingStage}, ${record.processingError},
      ${record.professorLabel}, ${record.professorConfidence},
      ${JSON.stringify(record.topicLabels)}::jsonb,
      ${record.audioUrl ?? null}, ${record.rawTranscriptInput ?? null},
      ${JSON.stringify(record.sourceAssets)}::jsonb,
      '[]'::jsonb, NULL, '[]'::jsonb, ${record.createdAt}, ${record.updatedAt}
    )
  `;
  await sql`
    INSERT INTO nkb_ink_pages (lecture_id, workspace_id, pages, updated_at)
    VALUES (${record.id}, ${workspaceId}, ${JSON.stringify(initialPages)}::jsonb, ${record.updatedAt})
    ON CONFLICT (lecture_id) DO NOTHING
  `;
  return record;
}

export async function pgUpdateLecture(
  workspaceId: string,
  lectureId: string,
  patch: {
    title?: string | undefined;
    rawTranscriptInput?: string | undefined;
    durationMs?: number | undefined;
  },
): Promise<StoredLectureRecord | null> {
  await ensurePostgresSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM nkb_lectures WHERE id = ${lectureId} AND workspace_id = ${workspaceId} LIMIT 1
  `;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  const current = rowToLectureBundle(row);
  const nextTitle = patch.title?.trim() || current.record.title;
  const nextRaw =
    typeof patch.rawTranscriptInput === "string"
      ? patch.rawTranscriptInput
      : (current.record.rawTranscriptInput ?? null);
  const nextDuration =
    typeof patch.durationMs === "number" && patch.durationMs > 0
      ? Math.round(patch.durationMs)
      : current.record.durationMs;

  let nextNotes = current.notes;
  if (nextNotes && patch.title?.trim()) {
    nextNotes = { ...nextNotes, title: nextTitle };
  }

  const now = new Date().toISOString();
  await sql`
    UPDATE nkb_lectures
    SET title = ${nextTitle},
        raw_transcript_input = ${nextRaw},
        duration_ms = ${nextDuration},
        notes = ${nextNotes ? JSON.stringify(nextNotes) : null}::jsonb,
        updated_at = ${now}
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;

  return {
    ...current.record,
    title: nextTitle,
    durationMs: nextDuration,
    ...(typeof nextRaw === "string" ? { rawTranscriptInput: nextRaw } : {}),
    updatedAt: now,
  };
}

export async function pgDeleteLecture(
  workspaceId: string,
  lectureId: string,
): Promise<{ deleted: boolean; deletedAssetUrls: string[] }> {
  await ensurePostgresSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT course_id, source_assets FROM nkb_lectures
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return { deleted: false, deletedAssetUrls: [] };

  const assets = asJsonArray<StoredSourceAsset>(row.source_assets);
  const urls = assets
    .map((a) => a.publicUrl)
    .filter((u): u is string => typeof u === "string" && u.length > 0);

  const courseId = String(row.course_id);
  await sql`
    DELETE FROM nkb_lectures WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;

  const knowledgeRows = await sql`
    SELECT flashcards FROM nkb_course_knowledge
    WHERE course_id = ${courseId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  if (knowledgeRows[0]) {
    const kept = asJsonArray<Flashcard>(knowledgeRows[0].flashcards).filter(
      (fc) => fc.lectureId !== lectureId,
    );
    await sql`
      UPDATE nkb_course_knowledge
      SET flashcards = ${JSON.stringify(kept)}::jsonb, updated_at = NOW()
      WHERE course_id = ${courseId} AND workspace_id = ${workspaceId}
    `;
  }

  return { deleted: true, deletedAssetUrls: urls };
}

export async function pgAddSourceAsset(
  workspaceId: string,
  lectureId: string,
  asset: StoredSourceAsset,
  durationMs?: number,
): Promise<boolean> {
  await ensurePostgresSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT source_assets, audio_url, duration_ms FROM nkb_lectures
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return false;

  const existingAssets = asJsonArray<StoredSourceAsset>(row.source_assets);
  existingAssets.push(asset);
  const nextAudioUrl = asset.publicUrl ?? (row.audio_url ? String(row.audio_url) : null);
  const nextDuration =
    durationMs && durationMs > 0
      ? Math.max(1000, Math.round(durationMs))
      : Number(row.duration_ms ?? 1000);

  await sql`
    UPDATE nkb_lectures
    SET source_assets = ${JSON.stringify(existingAssets)}::jsonb,
        audio_url = ${nextAudioUrl},
        duration_ms = ${nextDuration},
        updated_at = NOW()
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;
  return true;
}

export async function pgRemoveSourceAsset(
  workspaceId: string,
  lectureId: string,
  assetId: string,
): Promise<{ removedAsset: StoredSourceAsset | null; remainingAudioUrl: string | null }> {
  await ensurePostgresSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT source_assets FROM nkb_lectures
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return { removedAsset: null, remainingAudioUrl: null };

  const assets = asJsonArray<StoredSourceAsset>(row.source_assets);
  const idx = assets.findIndex((a) => a.id === assetId);
  if (idx === -1) return { removedAsset: null, remainingAudioUrl: null };
  const [removed] = assets.splice(idx, 1);

  const fallbackAudio = [...assets]
    .reverse()
    .find((a) => (a.kind === "audio" || a.kind === "video") && a.publicUrl);
  const remainingAudioUrl = fallbackAudio?.publicUrl ?? null;

  await sql`
    UPDATE nkb_lectures
    SET source_assets = ${JSON.stringify(assets)}::jsonb,
        audio_url = ${remainingAudioUrl},
        updated_at = NOW()
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;

  return { removedAsset: removed ?? null, remainingAudioUrl };
}

export async function pgSetLectureProcessingState(
  workspaceId: string,
  lectureId: string,
  patch: {
    status: StoredLectureRecord["status"];
    processingProgress: number;
    processingStage: string | null;
    processingError: string | null;
  },
): Promise<void> {
  await ensurePostgresSchema();
  const sql = getSql();
  await sql`
    UPDATE nkb_lectures
    SET status = ${patch.status},
        processing_progress = ${patch.processingProgress},
        processing_stage = ${patch.processingStage},
        processing_error = ${patch.processingError},
        updated_at = NOW()
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;
}

export async function pgSaveProcessingResult(params: {
  workspaceId: string;
  courseId: string;
  lectureId: string;
  durationMs: number;
  professorLabel: string;
  professorConfidence: number;
  topicLabels: string[];
  audioUrl: string | null;
  transcript: TranscriptSegment[];
  notes: NoteDocument;
  clips: AudioClipManifest[];
  concepts: Concept[];
  conceptEdges: ConceptEdge[];
  flashcards: Flashcard[];
  newMastery: Record<string, MasteryState>;
}): Promise<void> {
  await ensurePostgresSchema();
  const sql = getSql();

  await sql`
    UPDATE nkb_lectures
    SET status = 'ready',
        processing_progress = 1,
        processing_stage = 'completed',
        processing_error = NULL,
        duration_ms = ${params.durationMs},
        professor_label = ${params.professorLabel},
        professor_confidence = ${params.professorConfidence},
        topic_labels = ${JSON.stringify(params.topicLabels)}::jsonb,
        audio_url = ${params.audioUrl},
        transcript = ${JSON.stringify(params.transcript)}::jsonb,
        notes = ${JSON.stringify(params.notes)}::jsonb,
        clips = ${JSON.stringify(params.clips)}::jsonb,
        updated_at = NOW()
    WHERE id = ${params.lectureId} AND workspace_id = ${params.workspaceId}
  `;

  await sql`
    INSERT INTO nkb_course_knowledge (course_id, workspace_id, concepts, concept_edges, flashcards, updated_at)
    VALUES (
      ${params.courseId}, ${params.workspaceId},
      ${JSON.stringify(params.concepts)}::jsonb,
      ${JSON.stringify(params.conceptEdges)}::jsonb,
      ${JSON.stringify(params.flashcards)}::jsonb,
      NOW()
    )
    ON CONFLICT (course_id) DO UPDATE SET
      concepts = EXCLUDED.concepts,
      concept_edges = EXCLUDED.concept_edges,
      flashcards = EXCLUDED.flashcards,
      updated_at = NOW()
    WHERE nkb_course_knowledge.workspace_id = ${params.workspaceId}
  `;

  for (const [conceptId, state] of Object.entries(params.newMastery)) {
    await sql`
      INSERT INTO nkb_mastery (workspace_id, concept_id, state, updated_at)
      VALUES (${params.workspaceId}, ${conceptId}, ${JSON.stringify(state)}::jsonb, NOW())
      ON CONFLICT (workspace_id, concept_id) DO NOTHING
    `;
  }
}

export async function pgSaveInkPages(
  workspaceId: string,
  lectureId: string,
  pages: InkPage[],
): Promise<InkPage[] | null> {
  await ensurePostgresSchema();
  const sql = getSql();
  const owned = await sql`
    SELECT 1 FROM nkb_lectures WHERE id = ${lectureId} AND workspace_id = ${workspaceId} LIMIT 1
  `;
  if (owned.length === 0) return null;

  const now = new Date().toISOString();
  const normalized = pages.map((page, idx) => ({
    ...page,
    workspaceId,
    lectureId,
    pageNumber: idx + 1,
    updatedAt: now,
  }));
  await sql`
    INSERT INTO nkb_ink_pages (lecture_id, workspace_id, pages, updated_at)
    VALUES (${lectureId}, ${workspaceId}, ${JSON.stringify(normalized)}::jsonb, ${now})
    ON CONFLICT (lecture_id) DO UPDATE SET
      pages = EXCLUDED.pages,
      updated_at = EXCLUDED.updated_at
    WHERE nkb_ink_pages.workspace_id = ${workspaceId}
  `;
  return normalized;
}

export async function pgSaveNotes(
  workspaceId: string,
  lectureId: string,
  document: NoteDocument,
): Promise<NoteDocument | null> {
  await ensurePostgresSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT notes FROM nkb_lectures
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  const currentNotes = asJsonObject<NoteDocument>(row.notes);
  const nextDoc: NoteDocument = {
    ...document,
    lectureId,
    version: (currentNotes?.version ?? 0) + 1,
  };
  await sql`
    UPDATE nkb_lectures
    SET notes = ${JSON.stringify(nextDoc)}::jsonb, updated_at = NOW()
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;
  return nextDoc;
}

export async function pgSaveTranscriptSegments(
  workspaceId: string,
  lectureId: string,
  segments: TranscriptSegment[],
): Promise<void> {
  await ensurePostgresSchema();
  const sql = getSql();
  await sql`
    UPDATE nkb_lectures
    SET transcript = ${JSON.stringify(segments)}::jsonb, updated_at = NOW()
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;
}

export async function pgSaveClips(
  workspaceId: string,
  lectureId: string,
  clips: AudioClipManifest[],
): Promise<void> {
  await ensurePostgresSchema();
  const sql = getSql();
  await sql`
    UPDATE nkb_lectures
    SET clips = ${JSON.stringify(clips)}::jsonb, updated_at = NOW()
    WHERE id = ${lectureId} AND workspace_id = ${workspaceId}
  `;
}

export async function pgSaveCourseFlashcards(
  workspaceId: string,
  courseId: string,
  flashcards: Flashcard[],
): Promise<boolean> {
  await ensurePostgresSchema();
  const sql = getSql();
  const owned = await sql`
    SELECT 1 FROM nkb_courses WHERE id = ${courseId} AND workspace_id = ${workspaceId} LIMIT 1
  `;
  if (owned.length === 0) return false;
  await sql`
    INSERT INTO nkb_course_knowledge (course_id, workspace_id, concepts, concept_edges, flashcards, updated_at)
    VALUES (${courseId}, ${workspaceId}, '[]'::jsonb, '[]'::jsonb, ${JSON.stringify(flashcards)}::jsonb, NOW())
    ON CONFLICT (course_id) DO UPDATE SET
      flashcards = EXCLUDED.flashcards,
      updated_at = NOW()
    WHERE nkb_course_knowledge.workspace_id = ${workspaceId}
  `;
  return true;
}

export async function pgApplyStudyReview(params: {
  workspaceId: string;
  updatedMastery: MasteryState[];
  allCourseMastery: MasteryState[];
  event: StudyEventRecord;
}): Promise<void> {
  await ensurePostgresSchema();
  const sql = getSql();
  for (const state of params.allCourseMastery) {
    await sql`
      INSERT INTO nkb_mastery (workspace_id, concept_id, state, updated_at)
      VALUES (${params.workspaceId}, ${state.conceptId}, ${JSON.stringify(state)}::jsonb, NOW())
      ON CONFLICT (workspace_id, concept_id) DO UPDATE SET
        state = EXCLUDED.state,
        updated_at = NOW()
    `;
  }
  await sql`
    INSERT INTO nkb_study_events (id, workspace_id, course_id, lecture_id, event, occurred_at)
    VALUES (
      ${params.event.id},
      ${params.workspaceId},
      ${params.event.courseId},
      ${params.event.lectureId},
      ${JSON.stringify(params.event)}::jsonb,
      ${params.event.occurredAt}
    )
  `;
}

export async function pgInsertSampleIntoWorkspace(
  workspaceId: string,
): Promise<{ courseId: string; lectureId: string }> {
  await pgEnsureWorkspace(workspaceId);
  const sample = buildSampleCourseBundle(workspaceId);
  const sql = getSql();
  const lecture = sample.lectures[0]!;

  await sql`
    INSERT INTO nkb_courses (id, workspace_id, title, code, term, description)
    VALUES (
      ${sample.course.id}, ${workspaceId}, ${sample.course.title},
      ${sample.course.code}, ${sample.course.term}, ${sample.course.description ?? null}
    )
    ON CONFLICT (id) DO NOTHING
  `;

  await sql`
    INSERT INTO nkb_course_knowledge (course_id, workspace_id, concepts, concept_edges, flashcards)
    VALUES (
      ${sample.course.id}, ${workspaceId},
      ${JSON.stringify(sample.concepts)}::jsonb,
      ${JSON.stringify(sample.conceptEdges)}::jsonb,
      ${JSON.stringify(sample.flashcards)}::jsonb
    )
    ON CONFLICT (course_id) DO NOTHING
  `;

  await sql`
    INSERT INTO nkb_lectures (
      id, workspace_id, course_id, title, occurred_at, duration_ms, status,
      processing_progress, processing_stage, processing_error, professor_label,
      professor_confidence, topic_labels, audio_url, raw_transcript_input,
      source_assets, transcript, notes, clips, created_at, updated_at
    )
    VALUES (
      ${lecture.id}, ${workspaceId}, ${lecture.courseId}, ${lecture.title},
      ${lecture.occurredAt}, ${lecture.durationMs}, ${lecture.status},
      ${lecture.processingProgress}, ${lecture.processingStage}, ${lecture.processingError},
      ${lecture.professorLabel}, ${lecture.professorConfidence},
      ${JSON.stringify(lecture.topicLabels)}::jsonb,
      ${lecture.audioUrl ?? null}, null,
      ${JSON.stringify(lecture.sourceAssets)}::jsonb,
      ${JSON.stringify(sample.transcripts[lecture.id] ?? [])}::jsonb,
      ${JSON.stringify(sample.notes[lecture.id] ?? null)}::jsonb,
      ${JSON.stringify(sample.clips[lecture.id] ?? [])}::jsonb,
      ${lecture.createdAt}, ${lecture.updatedAt}
    )
    ON CONFLICT (id) DO NOTHING
  `;

  const pages = sample.inkPages[lecture.id] ?? [];
  await sql`
    INSERT INTO nkb_ink_pages (lecture_id, workspace_id, pages, updated_at)
    VALUES (${lecture.id}, ${workspaceId}, ${JSON.stringify(pages)}::jsonb, ${lecture.updatedAt})
    ON CONFLICT (lecture_id) DO NOTHING
  `;

  for (const [conceptId, state] of Object.entries(sample.mastery)) {
    await sql`
      INSERT INTO nkb_mastery (workspace_id, concept_id, state, updated_at)
      VALUES (${workspaceId}, ${conceptId}, ${JSON.stringify(state)}::jsonb, NOW())
      ON CONFLICT (workspace_id, concept_id) DO NOTHING
    `;
  }

  return { courseId: sample.course.id, lectureId: lecture.id };
}

export async function pgFindUserByEmail(email: string): Promise<{
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  workspaceId: string | null;
} | null> {
  await ensurePostgresSchema();
  const sql = getSql();
  const normalized = email.trim().toLowerCase();
  const users = await sql`
    SELECT id, email, display_name, password_hash FROM nkb_users WHERE email = ${normalized} LIMIT 1
  `;
  const user = users[0];
  if (!user) return null;

  const workspaces = await sql`
    SELECT id FROM nkb_workspaces WHERE owner_user_id = ${String(user.id)} ORDER BY created_at ASC LIMIT 1
  `;
  return {
    id: String(user.id),
    email: String(user.email),
    displayName: String(user.display_name),
    passwordHash: String(user.password_hash),
    workspaceId: workspaces[0] ? String(workspaces[0].id) : null,
  };
}

export async function pgRegisterUserWithWorkspace(params: {
  userId: string;
  email: string;
  displayName: string;
  passwordHash: string;
  workspaceId: string;
}): Promise<string> {
  await ensurePostgresSchema();
  const sql = getSql();
  const existingWs = await sql`
    SELECT owner_user_id FROM nkb_workspaces WHERE id = ${params.workspaceId} LIMIT 1
  `;
  let targetWorkspaceId = params.workspaceId;
  if (existingWs[0]?.owner_user_id) {
    targetWorkspaceId = `ws-${crypto.randomUUID()}`;
  }

  await pgEnsureWorkspace(targetWorkspaceId);
  await sql`
    INSERT INTO nkb_users (id, email, display_name, password_hash)
    VALUES (${params.userId}, ${params.email.trim().toLowerCase()}, ${params.displayName.trim()}, ${params.passwordHash})
  `;
  const claimed = await sql`
    UPDATE nkb_workspaces
    SET owner_user_id = ${params.userId}, updated_at = NOW()
    WHERE id = ${targetWorkspaceId} AND owner_user_id IS NULL
    RETURNING id
  `;
  if (claimed.length === 0) {
    const freshId = `ws-${crypto.randomUUID()}`;
    await sql`
      INSERT INTO nkb_workspaces (id, owner_user_id, name)
      VALUES (${freshId}, ${params.userId}, 'Personal Study Notebook')
    `;
    return freshId;
  }
  return targetWorkspaceId;
}

export async function pgClaimOrMergeWorkspace(params: {
  userId: string;
  currentGuestWorkspaceId: string;
  existingUserWorkspaceId: string | null;
}): Promise<string> {
  await ensurePostgresSchema();
  const sql = getSql();

  const guestRows = await sql`
    SELECT owner_user_id FROM nkb_workspaces WHERE id = ${params.currentGuestWorkspaceId} LIMIT 1
  `;
  const guestOwner = guestRows[0]?.owner_user_id ? String(guestRows[0].owner_user_id) : null;

  if (guestOwner && guestOwner !== params.userId) {
    if (params.existingUserWorkspaceId) {
      return params.existingUserWorkspaceId;
    }
    const freshId = `ws-${crypto.randomUUID()}`;
    await sql`
      INSERT INTO nkb_workspaces (id, owner_user_id, name)
      VALUES (${freshId}, ${params.userId}, 'Personal Study Notebook')
    `;
    return freshId;
  }

  if (!params.existingUserWorkspaceId) {
    await pgEnsureWorkspace(params.currentGuestWorkspaceId);
    const claimed = await sql`
      UPDATE nkb_workspaces
      SET owner_user_id = ${params.userId}, updated_at = NOW()
      WHERE id = ${params.currentGuestWorkspaceId} AND (owner_user_id IS NULL OR owner_user_id = ${params.userId})
      RETURNING id
    `;
    if (claimed.length > 0) {
      return params.currentGuestWorkspaceId;
    }
    const freshId = `ws-${crypto.randomUUID()}`;
    await sql`
      INSERT INTO nkb_workspaces (id, owner_user_id, name)
      VALUES (${freshId}, ${params.userId}, 'Personal Study Notebook')
    `;
    return freshId;
  }

  if (params.existingUserWorkspaceId === params.currentGuestWorkspaceId) {
    return params.existingUserWorkspaceId;
  }

  if (guestRows.length === 0) {
    return params.existingUserWorkspaceId;
  }

  const targetId = params.existingUserWorkspaceId;
  const guestId = params.currentGuestWorkspaceId;

  // Merge any unowned guest work created before signing in so zero user data is lost
  await sql`UPDATE nkb_courses SET workspace_id = ${targetId} WHERE workspace_id = ${guestId}`;
  await sql`UPDATE nkb_lectures SET workspace_id = ${targetId} WHERE workspace_id = ${guestId}`;
  await sql`UPDATE nkb_ink_pages SET workspace_id = ${targetId} WHERE workspace_id = ${guestId}`;
  await sql`UPDATE nkb_course_knowledge SET workspace_id = ${targetId} WHERE workspace_id = ${guestId}`;
  await sql`UPDATE nkb_study_events SET workspace_id = ${targetId} WHERE workspace_id = ${guestId}`;

  const guestMastery = await sql`
    SELECT concept_id, state FROM nkb_mastery WHERE workspace_id = ${guestId}
  `;
  for (const row of guestMastery) {
    await sql`
      INSERT INTO nkb_mastery (workspace_id, concept_id, state, updated_at)
      VALUES (${targetId}, ${String(row.concept_id)}, ${JSON.stringify(row.state)}::jsonb, NOW())
      ON CONFLICT (workspace_id, concept_id) DO NOTHING
    `;
  }
  await sql`DELETE FROM nkb_mastery WHERE workspace_id = ${guestId}`;
  await sql`DELETE FROM nkb_workspaces WHERE id = ${guestId} AND owner_user_id IS NULL`;

  return targetId;
}
