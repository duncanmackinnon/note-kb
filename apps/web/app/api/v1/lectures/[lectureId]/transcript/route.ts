import { transcriptViewSchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getTranscript, updateTranscriptSegment } from "@/lib/repository";

const updateSegmentSchema = z.object({
  segmentId: z.string().min(1),
  correctedText: z.string().min(1).max(8000).optional(),
  speakerLabel: z.string().min(1).max(80).optional(),
});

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const parsed = updateSegmentSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid transcript edit payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const updated = await updateTranscriptSegment({
    lectureId,
    ...parsed.data,
  });
  if (!updated) {
    return NextResponse.json({ error: "Transcript segment not found" }, { status: 404 });
  }
  return NextResponse.json({ data: updated });
}
