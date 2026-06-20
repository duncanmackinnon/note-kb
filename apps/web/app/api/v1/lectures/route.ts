import { lectureSummarySchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { listLectures } from "@/lib/repository";

export async function GET() {
  const lectures = await listLectures();
  return NextResponse.json({ data: lectures });
}

export async function POST(request: Request) {
  const body = (await request.json()) as Record<string, unknown>;
  const now = new Date().toISOString();
  const lecture = lectureSummarySchema.parse({
    id: crypto.randomUUID(),
    courseId: body.courseId,
    title: body.title,
    occurredAt: body.occurredAt ?? now,
    durationMs: body.durationMs ?? 1,
    status: "draft",
    processingProgress: 0,
    professorLabel: null,
    professorConfidence: null,
    topicLabels: [],
  });
  return NextResponse.json({ data: lecture }, { status: 201 });
}
