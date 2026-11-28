import { NextResponse } from "next/server";
import { z } from "zod";

import { createCustomClip, deleteCustomClip, getClips } from "@/lib/repository";

const createClipBodySchema = z.object({
  title: z.string().min(1).max(200),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  transcript: z.string().max(4000).default(""),
  speakerId: z.string().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  return NextResponse.json({ data: await getClips(lectureId) });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const parsed = createClipBodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid clip payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  try {
    const created = await createCustomClip({
      lectureId,
      ...parsed.data,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create clip" },
      { status: 404 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const { searchParams } = new URL(request.url);
  const clipId = searchParams.get("clipId");
  if (!clipId) {
    return NextResponse.json({ error: "clipId is required" }, { status: 400 });
  }
  const deleted = await deleteCustomClip(lectureId, clipId);
  if (!deleted) {
    return NextResponse.json({ error: "Clip not found" }, { status: 404 });
  }
  return NextResponse.json({ data: { deleted: true } });
}
