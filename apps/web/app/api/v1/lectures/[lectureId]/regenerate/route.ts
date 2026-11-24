import { NextResponse } from "next/server";
import { triggerLectureProcessing } from "@/lib/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  try {
    const result = await triggerLectureProcessing(lectureId);
    if (result.status === "failed") {
      return NextResponse.json({ error: result.error ?? "Regeneration failed" }, { status: 400 });
    }
    return NextResponse.json({ data: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lecture not found" },
      { status: 404 },
    );
  }
}
