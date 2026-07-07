import { NextResponse } from "next/server";

import { noteThemeSchema } from "@note-kb/contracts";
import { demoLecture } from "@/lib/demo-data";

export async function POST(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  if (lectureId !== demoLecture.id) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { theme?: unknown };
  const theme = noteThemeSchema.catch("academic").parse(body.theme);
  return NextResponse.json(
    {
      data: {
        artifactVersion: 2,
        contentAnalysisReused: true,
        requestedTheme: theme,
        status: "queued",
      },
    },
    { status: 202 },
  );
}
