import { NextResponse } from "next/server";

import { demoLecture } from "@/lib/demo-data";

const stages = [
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
];

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  if (lectureId !== demoLecture.id) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({
    data: {
      lecture: demoLecture,
      runId: "run-demo-gradient-descent",
      stages: stages.map((stage) => ({
        stage,
        status: "completed",
        attempt: 1,
      })),
      temporaryRawAudioExpiresAt: "2026-06-19T14:00:00.000Z",
    },
  });
}
