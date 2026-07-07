import { NextResponse } from "next/server";

import {
  demoClips,
  demoConceptEdges,
  demoConcepts,
  demoLecture,
  demoNotes,
  demoTranscript,
} from "@/lib/demo-data";

export async function POST(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  if (lectureId !== demoLecture.id) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({
    data: {
      schemaVersion: 1,
      lecture: demoLecture,
      transcriptLayers: ["evidence", "corrected", "focused"],
      transcriptSegmentCount: demoTranscript.length,
      noteDocument: { id: demoNotes.id, version: demoNotes.version },
      clips: demoClips,
      conceptSubset: {
        concepts: demoConcepts.map(({ id, label, kind }) => ({ id, label, kind })),
        edges: demoConceptEdges,
      },
      encryption: {
        requiredForDownload: true,
        algorithm: "AES-256-GCM",
      },
      manifestHash: "sha256:demo-bundle-manifest",
    },
  });
}
