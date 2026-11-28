import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";

import { getLectureRecord, isBlobStorageEnabled } from "@/lib/repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  if (!isBlobStorageEnabled()) {
    return NextResponse.json(
      { error: "Vercel Blob storage is not configured" },
      { status: 503 },
    );
  }

  const { lectureId } = await context.params;
  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const lecture = await getLectureRecord(lectureId);
        if (!lecture) {
          throw new Error("Lecture not found in this workspace");
        }
        const expectedPrefix = `workspaces/${lecture.workspaceId}/${lectureId}/`;
        if (
          !pathname ||
          pathname.startsWith("/") ||
          pathname.includes("\\") ||
          pathname.includes("\0") ||
          pathname.split("/").some((segment) => segment === "..") ||
          !pathname.startsWith(expectedPrefix)
        ) {
          throw new Error("Invalid upload pathname for workspace");
        }
        return {
          allowedContentTypes: [
            "audio/*",
            "video/*",
            "text/plain",
            "text/vtt",
            "text/markdown",
            "application/x-subrip",
            "application/octet-stream",
          ],
          maximumSizeInBytes: 250 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // Asset metadata is registered via PATCH /uploads immediately after upload() resolves
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Blob upload authorization failed" },
      { status: 400 },
    );
  }
}
