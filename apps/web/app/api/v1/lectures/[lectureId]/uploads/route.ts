import { NextResponse } from "next/server";
import { z } from "zod";

import {
  registerRemoteBlobAssetForLecture,
  removeSourceAssetFromLecture,
  storeUploadedFileForLecture,
} from "@/lib/repository";

const remoteAssetSchema = z.object({
  fileName: z.string().min(1).max(260),
  mimeType: z.string().min(1).max(120),
  byteSize: z.number().int().nonnegative(),
  url: z.string().url(),
  durationMs: z.number().int().positive().max(86_400_000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json({ error: "Expected multipart/form-data upload" }, { status: 400 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const rawDuration = formData.get("durationMs");
  const parsedDuration =
    typeof rawDuration === "string" && Number.isFinite(Number(rawDuration))
      ? Math.round(Number(rawDuration))
      : undefined;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Expected a file field" }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  try {
    const saved = await storeUploadedFileForLecture({
      lectureId,
      fileName: file.name || "recording.webm",
      mimeType: file.type || "application/octet-stream",
      bytes: new Uint8Array(arrayBuffer),
      durationMs: parsedDuration,
    });
    return NextResponse.json(
      {
        data: {
          assetId: saved.assetId,
          audioUrl: saved.audioUrl,
          fileName: file.name,
          byteSize: arrayBuffer.byteLength,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 404 },
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const parsed = remoteAssetSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid uploaded asset payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const asset = await registerRemoteBlobAssetForLecture({
      lectureId,
      ...parsed.data,
    });
    return NextResponse.json({ data: asset }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not attach asset" },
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
  const assetId = searchParams.get("assetId");
  if (!assetId) {
    return NextResponse.json({ error: "assetId is required" }, { status: 400 });
  }
  const removed = await removeSourceAssetFromLecture({ lectureId, assetId });
  if (!removed) {
    return NextResponse.json({ error: "Source asset not found" }, { status: 404 });
  }
  return NextResponse.json({ data: { deleted: true } });
}
