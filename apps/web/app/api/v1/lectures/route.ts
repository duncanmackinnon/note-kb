import { NextResponse } from "next/server";
import { z } from "zod";

import { createLecture, listLectures } from "@/lib/repository";
import { toLectureSummary } from "@/lib/store/local-store";

const createLectureBodySchema = z.object({
  workspaceId: z.string().optional(),
  courseId: z.string().min(1),
  title: z.string().min(1).max(240),
  occurredAt: z.string().optional(),
  rawTranscriptInput: z.string().max(250_000).optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const courseId = searchParams.get("courseId") ?? undefined;
  const lectures = await listLectures(courseId);
  return NextResponse.json({ data: lectures });
}

export async function POST(request: Request) {
  const parsed = createLectureBodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lecture payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;
  try {
    const record = await createLecture({
      courseId: body.courseId,
      title: body.title,
      occurredAt: body.occurredAt,
      rawTranscriptInput: body.rawTranscriptInput,
    });
    return NextResponse.json({ data: toLectureSummary(record), detail: record }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Course not found" },
      { status: 404 },
    );
  }
}
