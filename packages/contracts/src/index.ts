import { z } from "zod";

export const transcriptViewSchema = z.enum(["evidence", "corrected", "focused"]);
export type TranscriptView = z.infer<typeof transcriptViewSchema>;

export const semanticZoomLevelSchema = z.enum(["summary", "standard", "deep"]);
export type SemanticZoomLevel = z.infer<typeof semanticZoomLevelSchema>;

export const speakerRoleSchema = z.enum([
  "professor",
  "likely_professor",
  "student",
  "unknown",
]);
export type SpeakerRole = z.infer<typeof speakerRoleSchema>;

export const turnKindSchema = z.enum([
  "professor_speech",
  "relevant_question",
  "clarification_request",
  "student_answer",
  "administrative_exchange",
  "side_conversation",
  "noise",
  "uncertain",
]);
export type TurnKind = z.infer<typeof turnKindSchema>;

export const reconstructionKindSchema = z.enum([
  "RECOVERED_AUDIO",
  "CORRECTED_ASR",
  "SEMANTIC_RECONSTRUCTION",
  "UNRECOVERABLE",
]);
export type ReconstructionKind = z.infer<typeof reconstructionKindSchema>;

export const evidenceReferenceSchema = z.object({
  id: z.string(),
  sourceType: z.enum([
    "transcript",
    "audio",
    "video",
    "slide",
    "document",
    "spreadsheet",
    "image",
    "note",
    "ink",
  ]),
  sourceId: z.string(),
  label: z.string(),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().optional(),
  page: z.number().int().positive().optional(),
  slide: z.number().int().positive().optional(),
  range: z.string().optional(),
  quote: z.string().optional(),
});
export type EvidenceReference = z.infer<typeof evidenceReferenceSchema>;

export const transcriptRevisionSchema = z.object({
  id: z.string(),
  segmentId: z.string(),
  originalText: z.string(),
  revisedText: z.string(),
  reason: z.enum([
    "punctuation",
    "terminology",
    "speaker_context",
    "asr_alternative",
    "recovered_audio",
  ]),
  confidence: z.number().min(0).max(1),
  evidence: z.array(evidenceReferenceSchema),
});
export type TranscriptRevision = z.infer<typeof transcriptRevisionSchema>;

export const reconstructionSchema = z.object({
  id: z.string(),
  segmentId: z.string(),
  kind: reconstructionKindSchema,
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  bestInterpretation: z.string().nullable(),
  interpretationLevel: z.enum(["wording", "meaning", "unknown"]),
  alternatives: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  evidence: z.array(evidenceReferenceSchema),
});
export type Reconstruction = z.infer<typeof reconstructionSchema>;

export const transcriptSegmentSchema = z.object({
  id: z.string(),
  lectureId: z.string(),
  speakerId: z.string(),
  speakerLabel: z.string(),
  speakerRole: speakerRoleSchema,
  turnKind: turnKindSchema,
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  evidenceText: z.string(),
  correctedText: z.string(),
  focusedText: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  speakerConfidence: z.number().min(0).max(1),
  overlapped: z.boolean(),
  collapsedInFocusedView: z.boolean(),
  revisions: z.array(transcriptRevisionSchema),
  reconstruction: reconstructionSchema.nullable(),
  evidence: z.array(evidenceReferenceSchema),
});
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;

export const timelineEventSchema = z.object({
  id: z.string(),
  lectureId: z.string(),
  kind: z.enum([
    "transcript",
    "slide_change",
    "board_change",
    "equation",
    "code",
    "figure",
    "audio_clip",
    "bookmark",
    "ink_note",
  ]),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative().optional(),
  title: z.string(),
  payload: z.record(z.string(), z.unknown()),
  evidence: z.array(evidenceReferenceSchema),
});
export type TimelineEvent = z.infer<typeof timelineEventSchema>;

export const conceptKindSchema = z.enum([
  "concept",
  "definition",
  "formula",
  "theorem",
  "procedure",
  "person",
  "event",
  "dataset",
  "code_symbol",
  "example",
  "misconception",
  "learning_objective",
]);
export type ConceptKind = z.infer<typeof conceptKindSchema>;

export const conceptEdgeKindSchema = z.enum([
  "PREREQUISITE_OF",
  "PART_OF",
  "EXAMPLE_OF",
  "DERIVED_FROM",
  "CAUSES",
  "CONTRASTS_WITH",
  "EQUIVALENT_TO",
  "GENERALIZES",
  "APPLIES_TO",
  "CORRECTS_MISCONCEPTION",
  "MENTIONED_IN",
  "ASSESSED_BY",
]);
export type ConceptEdgeKind = z.infer<typeof conceptEdgeKindSchema>;

export const conceptSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  label: z.string(),
  kind: conceptKindSchema,
  description: z.string(),
  mastery: z.number().min(0).max(1).optional(),
  evidence: z.array(evidenceReferenceSchema),
});
export type Concept = z.infer<typeof conceptSchema>;

export const conceptEdgeSchema = z.object({
  id: z.string(),
  sourceConceptId: z.string(),
  targetConceptId: z.string(),
  kind: conceptEdgeKindSchema,
  confidence: z.number().min(0).max(1),
  evidence: z.array(evidenceReferenceSchema),
});
export type ConceptEdge = z.infer<typeof conceptEdgeSchema>;

export const audioClipManifestSchema = z.object({
  id: z.string(),
  lectureId: z.string(),
  title: z.string(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  speakerId: z.string(),
  transcript: z.string(),
  localObjectKey: z.string().nullable(),
  cloudUrl: z.string().min(1).nullable(),
  checksum: z.string(),
  conceptIds: z.array(z.string()),
  evidence: z.array(evidenceReferenceSchema),
});
export type AudioClipManifest = z.infer<typeof audioClipManifestSchema>;

export const noteThemeSchema = z.enum([
  "academic",
  "revision",
  "handwritten",
  "presentation",
  "accessible",
]);
export type NoteTheme = z.infer<typeof noteThemeSchema>;

const citedBlockFields = {
  id: z.string(),
  citations: z.array(evidenceReferenceSchema),
};

export const noteBlockSchema = z.discriminatedUnion("type", [
  z.object({
    ...citedBlockFields,
    type: z.literal("heading"),
    level: z.number().int().min(1).max(4),
    text: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("explanation"),
    title: z.string().optional(),
    text: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("definition"),
    term: z.string(),
    definition: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("equation"),
    latex: z.string(),
    explanation: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("example"),
    title: z.string(),
    body: z.string(),
    steps: z.array(z.string()),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("warning"),
    title: z.string(),
    body: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("examCue"),
    body: z.string(),
    explicit: z.boolean(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("diagram"),
    title: z.string(),
    mermaid: z.string(),
    alt: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("code"),
    language: z.string(),
    code: z.string(),
    explanation: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("transcriptExcerpt"),
    text: z.string(),
    speaker: z.string(),
    startMs: z.number().int(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("audioClip"),
    clipId: z.string(),
    caption: z.string(),
  }),
  z.object({
    ...citedBlockFields,
    type: z.literal("reconstruction"),
    body: z.string(),
    confidence: z.number().min(0).max(1),
  }),
]);
export type NoteBlock = z.infer<typeof noteBlockSchema>;

export const exerciseSchema = z.object({
  id: z.string(),
  conceptIds: z.array(z.string()),
  kind: z.enum([
    "recall",
    "explanation",
    "application",
    "transfer",
    "error_diagnosis",
    "worked_completion",
    "exam_style",
    "connection",
  ]),
  difficulty: z.number().int().min(1).max(5),
  prompt: z.string(),
  hints: z.array(z.string()),
  answer: z.string(),
  validation: z.object({
    method: z.enum(["human", "symbolic", "numeric", "code", "model_crosscheck"]),
    status: z.enum(["pending", "passed", "failed"]),
  }),
  evidence: z.array(evidenceReferenceSchema),
});
export type Exercise = z.infer<typeof exerciseSchema>;

export const flashcardSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  lectureId: z.string().nullable(),
  conceptId: z.string().nullable(),
  kind: z.enum([
    "atomic",
    "explanation",
    "formula",
    "diagram",
    "audio",
    "error_correction",
  ]),
  front: z.string(),
  back: z.string(),
  citations: z.array(evidenceReferenceSchema),
});
export type Flashcard = z.infer<typeof flashcardSchema>;

export const noteDocumentSchema = z.object({
  id: z.string(),
  lectureId: z.string(),
  title: z.string(),
  theme: noteThemeSchema,
  learningObjectives: z.array(z.string()),
  overview: z.string(),
  blocks: z.array(noteBlockSchema),
  glossary: z.array(
    z.object({ term: z.string(), definition: z.string(), conceptId: z.string() }),
  ),
  exercises: z.array(exerciseSchema),
  summary: z.array(z.string()),
  prerequisites: z.array(z.string()),
  followUpTopics: z.array(z.string()),
  version: z.number().int().positive(),
});
export type NoteDocument = z.infer<typeof noteDocumentSchema>;

export const paperTemplateSchema = z.enum(["ruled", "grid", "cornell", "blank"]);
export type PaperTemplate = z.infer<typeof paperTemplateSchema>;

export const inkToolSchema = z.enum(["pen", "highlighter", "eraser", "select"]);
export type InkTool = z.infer<typeof inkToolSchema>;

export const inkPointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  pressure: z.number().min(0).max(1),
  tOffsetMs: z.number().nonnegative().optional(),
});
export type InkPoint = z.infer<typeof inkPointSchema>;

export const inkEvidenceAnchorSchema = z.object({
  id: z.string(),
  kind: z.enum(["note_block", "transcript_segment", "audio_clip"]),
  targetId: z.string(),
  label: z.string(),
  confidence: z.number().min(0).max(1),
  linkMethod: z.enum(["page_position", "time_proximity", "manual", "ocr_text"]),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().optional(),
  quote: z.string().optional(),
});
export type InkEvidenceAnchor = z.infer<typeof inkEvidenceAnchorSchema>;

export const inkStrokeSchema = z.object({
  id: z.string(),
  tool: inkToolSchema,
  color: z.string(),
  width: z.number().positive(),
  points: z.array(inkPointSchema),
  createdAt: z.string().datetime(),
  lectureTimestampMs: z.number().int().nonnegative().nullable().optional(),
  anchors: z.array(inkEvidenceAnchorSchema),
});
export type InkStroke = z.infer<typeof inkStrokeSchema>;

export const inkPageSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  lectureId: z.string(),
  pageNumber: z.number().int().positive().default(1),
  paperTemplate: paperTemplateSchema.default("ruled"),
  strokes: z.array(inkStrokeSchema),
  updatedAt: z.string().datetime(),
});
export type InkPage = z.infer<typeof inkPageSchema>;

export const masteryStateSchema = z.object({
  conceptId: z.string(),
  label: z.string(),
  mastery: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
  lastReviewedAt: z.string().datetime().nullable(),
  dueAt: z.string().datetime().nullable(),
  prerequisiteGapIds: z.array(z.string()),
  commonErrors: z.array(z.string()),
});
export type MasteryState = z.infer<typeof masteryStateSchema>;

export const studyRatingSchema = z.enum(["again", "hard", "good", "easy"]);
export type StudyRating = z.infer<typeof studyRatingSchema>;

export const studyReviewRequestSchema = z.object({
  courseId: z.string(),
  lectureId: z.string().optional(),
  itemType: z.enum(["flashcard", "exercise", "concept"]),
  itemId: z.string(),
  conceptIds: z.array(z.string()).min(1),
  rating: studyRatingSchema,
  usedHint: z.boolean().default(false),
  responseText: z.string().max(4000).optional(),
});
export type StudyReviewRequest = z.infer<typeof studyReviewRequestSchema>;

export const studyEventRecordSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  lectureId: z.string().nullable(),
  conceptIds: z.array(z.string()),
  itemType: z.enum(["flashcard", "exercise", "concept"]),
  itemId: z.string(),
  rating: studyRatingSchema,
  usedHint: z.boolean(),
  occurredAt: z.string().datetime(),
});
export type StudyEventRecord = z.infer<typeof studyEventRecordSchema>;

export const courseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  title: z.string().min(1).max(200),
  code: z.string().max(40).nullable(),
  term: z.string().max(60).nullable(),
  description: z.string().max(1000).optional(),
});
export type Course = z.infer<typeof courseSchema>;

export const lectureStatusSchema = z.enum([
  "draft",
  "uploading",
  "queued",
  "processing",
  "ready",
  "failed",
  "deleting",
]);
export type LectureStatus = z.infer<typeof lectureStatusSchema>;

export const lectureSummarySchema = z.object({
  id: z.string(),
  courseId: z.string(),
  title: z.string(),
  occurredAt: z.string().datetime(),
  durationMs: z.number().int().positive(),
  status: lectureStatusSchema,
  processingProgress: z.number().min(0).max(1),
  professorLabel: z.string().nullable(),
  professorConfidence: z.number().min(0).max(1).nullable(),
  topicLabels: z.array(z.string()),
  audioUrl: z.string().nullable().optional(),
  transcriptSegmentCount: z.number().int().nonnegative().optional(),
});
export type LectureSummary = z.infer<typeof lectureSummarySchema>;

export const queryModeSchema = z.enum([
  "evidence",
  "explain",
  "compare",
  "reconstruction",
  "synthesis",
  "study_coach",
  "find_moment",
]);
export type QueryMode = z.infer<typeof queryModeSchema>;

export const queryRequestSchema = z.object({
  workspaceId: z.string(),
  courseId: z.string(),
  lectureId: z.string().optional(),
  mode: queryModeSchema,
  question: z.string().min(1).max(4000),
});
export type QueryRequest = z.infer<typeof queryRequestSchema>;

export const queryResponseSchema = z.object({
  answer: z.string(),
  confidence: z.number().min(0).max(1),
  limitations: z.array(z.string()),
  citations: z.array(evidenceReferenceSchema),
  relatedConceptIds: z.array(z.string()),
  clipIds: z.array(z.string()),
  followUps: z.array(z.string()),
});
export type QueryResponse = z.infer<typeof queryResponseSchema>;
