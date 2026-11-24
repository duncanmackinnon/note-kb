import { lectureWorkflowStages } from "@note-kb/workflow";
import { NextResponse } from "next/server";

import { getLectureRecord } from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const lecture = await getLectureRecord(lectureId);
  if (!lecture) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }

  const activeIndex =
    lecture.status === "ready"
      ? lectureWorkflowStages.length
      : Math.floor(lecture.processingProgress * lectureWorkflowStages.length);

  return NextResponse.json({
    data: {
      lectureId,
      status: lecture.status,
      progress: lecture.processingProgress,
      currentStage: lecture.processingStage,
      error: lecture.processingError,
      stages: lectureWorkflowStages.map((stage, index) => ({
        stage,
        status:
          lecture.status === "ready" || index < activeIndex
            ? "completed"
            : lecture.status === "failed" && index === activeIndex
              ? "failed"
              : lecture.status === "processing" && index === activeIndex
                ? "running"
                : "pending",
        order: index + 1,
      })),
    },
  });
}
