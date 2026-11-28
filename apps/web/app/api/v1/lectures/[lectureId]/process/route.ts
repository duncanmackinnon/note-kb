import { NextResponse } from "next/server";

import {
  getLectureDetailBundle,
  triggerLectureProcessing,
} from "@/lib/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;

  try {
    const result = await triggerLectureProcessing(lectureId);
    if (result.status === "failed") {
      return NextResponse.json(
        { error: result.error ?? "Processing failed", data: result },
        { status: 400 },
      );
    }
    const bundle = await getLectureDetailBundle(lectureId);
    return NextResponse.json({
      data: {
        status: result.status,
        segmentCount: result.segmentCount,
        clipCount: result.clipCount,
        conceptCount: result.conceptCount,
        bundle,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lecture not found" },
      { status: 404 },
    );
  }
}
