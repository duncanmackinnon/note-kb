import { NextResponse } from "next/server";

import { demoLecture, demoTranscript } from "@/lib/demo-data";

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  if (lectureId !== demoLecture.id) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({
    data: demoTranscript.map((segment) => ({
      id: `timeline:${segment.id}`,
      lectureId,
      eventType: segment.reconstruction ? "reconstruction" : "transcript",
      startMs: segment.startMs,
      endMs: segment.endMs,
      label: segment.reconstruction
        ? "Contextual reconstruction requiring inspection"
        : segment.correctedText.slice(0, 90),
      sourceId: segment.id,
      confidence: segment.reconstruction?.confidence ?? segment.confidence,
    })),
  });
}
