export type LiveCourse = {
  id: string;
  title: string;
  code: string | null;
  term: string | null;
};

export type LiveTranscriptSegment = {
  id: string;
  lectureId: string;
  sequence: number;
  label: string;
  role: string;
  startMs: number;
  endMs: number;
  text: string;
  evidenceText: string;
  focusedText: string | null;
  turnKind: string;
  confidence: number;
  collapsedInFocusedView: boolean;
};

export type LiveLecture = {
  id: string;
  courseId: string;
  title: string;
  occurredAt: string | null;
  durationMs: number | null;
  status: string;
  processingProgress: number;
  topicLabels: string[];
  sourceAsset: {
    id: string;
    fileName: string;
    byteSize: number;
    createdAt: string;
  } | null;
  run: {
    id: string;
    status: string;
    currentStage: string | null;
    error: Record<string, unknown> | null;
    createdAt: string;
  } | null;
  transcriptSegments: LiveTranscriptSegment[];
  transcriptSegmentCount: number;
  transcriptEndMs: number | null;
  transcriptPreview: LiveTranscriptSegment[];
};

export type LiveWorkspaceData = {
  workspace: { id: string; name: string };
  courses: LiveCourse[];
  lectures: LiveLecture[];
};

export type CourseRow = {
  id: string;
  title: string;
  code: string | null;
  term: string | null;
};

export type LectureRow = {
  id: string;
  course_id: string;
  title: string;
  occurred_at: string | null;
  duration_ms: number | string | null;
  status: string;
  processing_progress: number | string | null;
  topic_labels: string[] | null;
};

export type SourceAssetRow = {
  id: string;
  lecture_id: string | null;
  file_name: string;
  byte_size: number | string;
  created_at: string;
};

export type ProcessingRunRow = {
  id: string;
  lecture_id: string;
  status: string;
  current_stage: string | null;
  error: Record<string, unknown> | null;
  created_at: string;
};

export type SpeakerRelation =
  | {
      label: string | null;
      role: string | null;
    }
  | {
      label: string | null;
      role: string | null;
    }[]
  | null;

export type TranscriptSegmentRow = {
  id: string;
  lecture_id: string;
  sequence: number | string;
  start_ms: number | string;
  end_ms: number | string;
  evidence_text: string | null;
  corrected_text: string | null;
  focused_text: string | null;
  turn_kind: string | null;
  confidence: number | string | null;
  collapsed_in_focused_view: boolean | null;
  speakers: SpeakerRelation;
};

export type LiveWorkspaceRows = {
  workspace: { id: string; name: string };
  courses: CourseRow[];
  lectures: LectureRow[];
  assets: SourceAssetRow[];
  runs: ProcessingRunRow[];
  segments: TranscriptSegmentRow[];
};

export function mapLiveWorkspaceRows(rows: LiveWorkspaceRows): LiveWorkspaceData {
  const assetsByLecture = new Map<string, SourceAssetRow>();
  for (const asset of rows.assets) {
    if (asset.lecture_id && !assetsByLecture.has(asset.lecture_id)) {
      assetsByLecture.set(asset.lecture_id, asset);
    }
  }

  const runsByLecture = new Map<string, ProcessingRunRow>();
  for (const run of rows.runs) {
    if (!runsByLecture.has(run.lecture_id)) {
      runsByLecture.set(run.lecture_id, run);
    }
  }

  const segmentsByLecture = new Map<string, LiveTranscriptSegment[]>();
  const sortedSegments = [...rows.segments].sort(
    (a, b) =>
      a.lecture_id.localeCompare(b.lecture_id) ||
      toNumber(a.sequence) - toNumber(b.sequence),
  );
  for (const segment of sortedSegments) {
    const speaker = Array.isArray(segment.speakers)
      ? segment.speakers[0]
      : segment.speakers;
    const evidenceText = segment.evidence_text ?? "";
    const correctedText = segment.corrected_text ?? evidenceText;
    const liveSegment: LiveTranscriptSegment = {
      id: segment.id,
      lectureId: segment.lecture_id,
      sequence: toNumber(segment.sequence),
      label: speaker?.label?.trim() || "Speaker",
      role: speaker?.role ?? "unknown",
      startMs: toNumber(segment.start_ms),
      endMs: toNumber(segment.end_ms),
      text: correctedText,
      evidenceText,
      focusedText: segment.focused_text,
      turnKind: segment.turn_kind ?? "uncertain",
      confidence: toNumber(segment.confidence ?? 0),
      collapsedInFocusedView: Boolean(segment.collapsed_in_focused_view),
    };
    const list = segmentsByLecture.get(segment.lecture_id) ?? [];
    list.push(liveSegment);
    segmentsByLecture.set(segment.lecture_id, list);
  }

  return {
    workspace: rows.workspace,
    courses: rows.courses.map((course) => ({
      id: course.id,
      title: course.title,
      code: course.code,
      term: course.term,
    })),
    lectures: rows.lectures.map((lecture) => {
      const sourceAsset = assetsByLecture.get(lecture.id);
      const run = runsByLecture.get(lecture.id);
      const transcriptSegments = segmentsByLecture.get(lecture.id) ?? [];
      const transcriptEndMs =
        transcriptSegments.length > 0
          ? Math.max(...transcriptSegments.map((segment) => segment.endMs))
          : null;
      return {
        id: lecture.id,
        courseId: lecture.course_id,
        title: lecture.title,
        occurredAt: lecture.occurred_at,
        durationMs: toNullableNumber(lecture.duration_ms),
        status: lecture.status,
        processingProgress: toNumber(lecture.processing_progress ?? 0),
        topicLabels: lecture.topic_labels ?? [],
        sourceAsset: sourceAsset
          ? {
              id: sourceAsset.id,
              fileName: sourceAsset.file_name,
              byteSize: toNumber(sourceAsset.byte_size),
              createdAt: sourceAsset.created_at,
            }
          : null,
        run: run
          ? {
              id: run.id,
              status: run.status,
              currentStage: run.current_stage,
              error: run.error,
              createdAt: run.created_at,
            }
          : null,
        transcriptSegments,
        transcriptSegmentCount: transcriptSegments.length,
        transcriptEndMs,
        transcriptPreview: transcriptSegments.slice(0, 4),
      };
    }),
  };
}

function toNumber(value: number | string): number {
  return typeof value === "number" ? value : Number(value);
}

function toNullableNumber(value: number | string | null): number | null {
  if (value === null) return null;
  return toNumber(value);
}
