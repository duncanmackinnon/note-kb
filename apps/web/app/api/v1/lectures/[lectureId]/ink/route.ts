import { inkPageSchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getInkPages, saveInkPages } from "@/lib/repository";

const saveInkBodySchema = z.object({
  pages: z.array(inkPageSchema).min(1).max(50),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  return NextResponse.json({ data: await getInkPages(lectureId) });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const parsed = saveInkBodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid ink pages payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  try {
    const saved = await saveInkPages(lectureId, parsed.data.pages);
    return NextResponse.json({ data: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lecture not found" },
      { status: 404 },
    );
  }
}
