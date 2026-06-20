import type { SpeakerRole, TranscriptSegment, TurnKind } from "@note-kb/contracts";

export const lectureWorkflowStages = [
  "validate_sources",
  "normalize_media",
  "transcribe",
  "diarize",
  "infer_professor",
  "align_multimodal_timeline",
  "classify_turns",
  "recover_interruptions",
  "correct_transcript",
  "update_course_model",
  "generate_notes",
  "generate_study_materials",
  "generate_clips",
  "publish",
  "cleanup_raw_media",
] as const;

export type LectureWorkflowStage = (typeof lectureWorkflowStages)[number];

export type StageResult = {
  stage: LectureWorkflowStage;
  status: "completed" | "skipped" | "failed";
  startedAt: string;
  completedAt: string;
  artifactIds: string[];
  metrics: Record<string, number>;
};

export interface LectureProcessingActivities {
  executeStage(lectureId: string, stage: LectureWorkflowStage): Promise<StageResult>;
}

export async function runLectureWorkflow(
  lectureId: string,
  activities: LectureProcessingActivities,
): Promise<StageResult[]> {
  const results: StageResult[] = [];
  for (const stage of lectureWorkflowStages) {
    const result = await activities.executeStage(lectureId, stage);
    results.push(result);
    if (result.status === "failed") break;
  }
  return results;
}

export type SpeakerFeatures = {
  speakerId: string;
  speakingShare: number;
  averageTurnDurationScore: number;
  temporalCoverage: number;
  instructionalLanguage: number;
  responseToQuestionPattern: number;
  courseTerminologyDensity: number;
  historicalVoiceSimilarity: number;
};

export type ProfessorInference = {
  speakerId: string;
  role: SpeakerRole;
  score: number;
  accepted: boolean;
  margin: number;
};

export function inferProfessor(features: SpeakerFeatures[]): ProfessorInference | null {
  if (features.length === 0) return null;

  const ranked = features
    .map((speaker) => ({
      speakerId: speaker.speakerId,
      score:
        0.3 * speaker.speakingShare +
        0.15 * speaker.averageTurnDurationScore +
        0.15 * speaker.temporalCoverage +
        0.15 * speaker.instructionalLanguage +
        0.1 * speaker.responseToQuestionPattern +
        0.1 * speaker.courseTerminologyDensity +
        0.05 * speaker.historicalVoiceSimilarity,
    }))
    .sort((a, b) => b.score - a.score);

  const first = ranked[0];
  if (!first) return null;
  const margin = first.score - (ranked[1]?.score ?? 0);
  const accepted = first.score >= 0.8 && margin >= 0.15;

  return {
    speakerId: first.speakerId,
    role: accepted ? "professor" : "likely_professor",
    score: first.score,
    accepted,
    margin,
  };
}

export function transcriptTextForView(
  segment: TranscriptSegment,
  view: "evidence" | "corrected" | "focused",
): string | null {
  if (view === "evidence") return segment.evidenceText;
  if (view === "corrected") return segment.correctedText;
  return segment.collapsedInFocusedView ? null : segment.focusedText;
}

export function defaultFocusedVisibility(kind: TurnKind): boolean {
  return !["side_conversation", "noise"].includes(kind);
}
