import { NextResponse } from "next/server";

import { demoLecture } from "@/lib/demo-data";

export async function POST(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  if (lectureId !== demoLecture.id) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json(
    {
      data: {
        runId: "run-demo-gradient-descent",
        workflowId: `lecture:${lectureId}:v1`,
        taskQueue: "lecture-processing",
        status: "completed",
        idempotentReplay: true,
      },
    },
    { status: 202 },
  );
}
