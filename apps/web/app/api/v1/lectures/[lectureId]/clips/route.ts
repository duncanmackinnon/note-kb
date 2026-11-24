import { NextResponse } from "next/server";
import { z } from "zod";

import { createCustomClip, getClips } from "@/lib/repository";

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
