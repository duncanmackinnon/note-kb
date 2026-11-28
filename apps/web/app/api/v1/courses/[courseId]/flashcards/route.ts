import { NextResponse } from "next/server";
import { z } from "zod";

import { createCustomFlashcard, deleteCustomFlashcard } from "@/lib/repository";

const createFlashcardSchema = z.object({
  lectureId: z.string().nullable().optional(),
  conceptId: z.string().nullable().optional(),
  kind: z.enum(["atomic", "explanation", "formula", "diagram", "audio", "error_correction"]).default("atomic"),
  front: z.string().min(1).max(1000),
  back: z.string().min(1).max(2000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const parsed = createFlashcardSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide both front and back text for the flashcard." },
      { status: 400 },
    );
  }
  try {
    const card = await createCustomFlashcard({
      courseId,
      ...parsed.data,
    });
    return NextResponse.json({ data: card }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Course not found" },
      { status: 404 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const { searchParams } = new URL(request.url);
  const flashcardId = searchParams.get("flashcardId");
  if (!flashcardId) {
    return NextResponse.json({ error: "flashcardId is required" }, { status: 400 });
  }
  const deleted = await deleteCustomFlashcard(courseId, flashcardId);
  if (!deleted) {
    return NextResponse.json({ error: "Flashcard not found" }, { status: 404 });
  }
  return NextResponse.json({ data: { deleted: true } });
}
