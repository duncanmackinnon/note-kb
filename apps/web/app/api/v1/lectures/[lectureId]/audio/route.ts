import { open, stat } from "node:fs/promises";
import { NextResponse } from "next/server";

import { resolveLectureAudioSource } from "@/lib/repository";

export async function GET(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const { searchParams } = new URL(request.url);
  const assetId = searchParams.get("assetId");
  const clipId = searchParams.get("clipId");

  const resolved = await resolveLectureAudioSource({ lectureId, assetId, clipId });
  if (!resolved) {
    return NextResponse.json({ error: "Audio asset not found" }, { status: 404 });
  }

  const info = await stat(resolved.filePath);
  const totalSize = info.size;
  const rangeHeader = request.headers.get("range");

  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [startStr, endStr] = rangeHeader.replace("bytes=", "").split("-");
    const start = Math.max(0, Number.parseInt(startStr ?? "0", 10) || 0);
    const requestedEnd = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;
    const end = Math.min(totalSize - 1, Number.isFinite(requestedEnd) ? requestedEnd : totalSize - 1);

    if (start >= totalSize || start > end) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${totalSize}` },
      });
    }

    const chunkLength = end - start + 1;
    const handle = await open(resolved.filePath, "r");
    try {
      const buffer = Buffer.alloc(chunkLength);
      await handle.read(buffer, 0, chunkLength, start);
      return new Response(buffer, {
        status: 206,
        headers: {
          "Content-Type": resolved.mimeType,
          "Content-Length": String(chunkLength),
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, max-age=3600",
        },
      });
    } finally {
      await handle.close();
    }
  }

  const handle = await open(resolved.filePath, "r");
  try {
    const buffer = Buffer.alloc(totalSize);
    await handle.read(buffer, 0, totalSize, 0);
    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": resolved.mimeType,
        "Content-Length": String(totalSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } finally {
    await handle.close();
  }
}
