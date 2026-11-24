import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { getLectureDetailBundle } from "@/lib/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const bundle = await getLectureDetailBundle(lectureId);
  if (!bundle) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }

  const exportedAt = new Date().toISOString();
  const payload = {
    schemaVersion: "1.0",
    exportedAt,
    lecture: bundle.lecture,
    transcript: bundle.transcript,
    notes: bundle.notes,
    clips: bundle.clips,
    inkPages: bundle.inkPages,
    concepts: bundle.concepts,
    conceptEdges: bundle.conceptEdges,
  };
  const serialized = JSON.stringify(payload);
  const manifestHash = `sha256:${createHash("sha256").update(serialized).digest("hex")}`;

  return NextResponse.json({
    data: {
      manifestHash,
      exportedAt,
      bundle: payload,
    },
  });
}
