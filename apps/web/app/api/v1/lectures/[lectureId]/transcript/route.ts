import { transcriptViewSchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { getTranscript } from "@/lib/repository";

export async function GET(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const { searchParams } = new URL(request.url);
  const view = transcriptViewSchema.catch("focused").parse(searchParams.get("view"));
  const transcript = await getTranscript(lectureId, view);
  if (!transcript) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({ data: transcript, view });
}
