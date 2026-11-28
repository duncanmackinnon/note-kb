import { NextResponse } from "next/server";
import { z } from "zod";

import {
  deleteLecture,
  getLectureDetailBundle,
  updateLecture,
} from "@/lib/repository";

const updateLectureSchema = z.object({
  title: z.string().min(1).max(240).optional(),
  rawTranscriptInput: z.string().max(250_000).optional(),
  durationMs: z.number().int().positive().max(86_400_000).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const bundle = await getLectureDetailBundle(lectureId);
  if (!bundle) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({ data: bundle });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const parsed = updateLectureSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const updated = await updateLecture(lectureId, parsed.data);
  if (!updated) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({ data: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const deleted = await deleteLecture(lectureId);
  if (!deleted) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({ data: { deleted: true } });
}
