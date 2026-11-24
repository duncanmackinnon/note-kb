import { noteDocumentSchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { getNotes, saveNotes } from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const notes = await getNotes(lectureId);
  if (!notes) {
    return NextResponse.json({ error: "Notes not found" }, { status: 404 });
  }
  return NextResponse.json({ data: notes });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const parsed = noteDocumentSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid NoteDocument payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const saved = await saveNotes(lectureId, parsed.data);
  return NextResponse.json({ data: saved });
}
