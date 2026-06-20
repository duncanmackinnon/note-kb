import { NextResponse } from "next/server";
import { getNotes } from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const notes = await getNotes(lectureId);
  if (!notes) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({ data: notes });
}
