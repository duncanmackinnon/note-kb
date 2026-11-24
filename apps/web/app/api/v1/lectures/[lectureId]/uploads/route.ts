import { NextResponse } from "next/server";

import {
  isSupabaseCloudMode,
  storeUploadedFileForLecture,
} from "@/lib/repository";
import { createClient } from "@/utils/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";

  // Direct multipart upload (used in local persistence mode for recorded & uploaded media/transcripts)
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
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
      });
      return NextResponse.json(
        {
          data: {
            mode: "local",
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

  // Signed upload handshake (Supabase Storage cloud mode)
  const body = (await request.json()) as {
    workspaceId?: string;
    fileName?: string;
    mimeType?: string;
    byteSize?: number;
    sha256?: string;
  };
  if (
    !body.workspaceId ||
    !body.fileName ||
    !body.mimeType ||
    !body.byteSize ||
    !body.sha256
  ) {
    return NextResponse.json({ error: "Missing upload metadata" }, { status: 400 });
  }

  const safeFileName = body.fileName.replace(/[^a-zA-Z0-9._-]+/g, "-");
  const objectPath = `${body.workspaceId}/${lectureId}/${crypto.randomUUID()}-${safeFileName}`;

  if (!isSupabaseCloudMode()) {
    return NextResponse.json({
      data: {
        mode: "local",
        uploadEndpoint: `/api/v1/lectures/${lectureId}/uploads`,
        objectPath,
      },
    });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { data: lecture, error: lectureError } = await supabase
    .from("lectures")
    .select("id, workspace_id")
    .eq("id", lectureId)
    .eq("workspace_id", body.workspaceId)
    .maybeSingle();
  if (lectureError || !lecture) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }

  const bucket = "raw-audio-temp";
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUploadUrl(objectPath);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({
    data: {
      mode: "live",
      bucket,
      objectPath,
      token: data.token,
      expiresInSeconds: 7200,
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  if (!isSupabaseCloudMode()) {
    return NextResponse.json({ error: "Cloud upload completion requires Supabase mode" }, { status: 400 });
  }
  const { lectureId } = await context.params;
  const body = (await request.json()) as {
    workspaceId?: string;
    fileName?: string;
    mimeType?: string;
    byteSize?: number;
    sha256?: string;
    bucket?: string;
    objectPath?: string;
  };
  if (
    !body.workspaceId ||
    !body.fileName ||
    !body.mimeType ||
    !body.byteSize ||
    !body.sha256 ||
    body.bucket !== "raw-audio-temp" ||
    !body.objectPath?.startsWith(`${body.workspaceId}/${lectureId}/`)
  ) {
    return NextResponse.json({ error: "Invalid upload completion" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { data: lecture } = await supabase
    .from("lectures")
    .select("course_id")
    .eq("id", lectureId)
    .eq("workspace_id", body.workspaceId)
    .maybeSingle();
  if (!lecture) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }

  const { data, error } = await supabase
    .from("source_assets")
    .insert({
      workspace_id: body.workspaceId,
      course_id: lecture.course_id,
      lecture_id: lectureId,
      kind: body.mimeType.startsWith("video/") ? "video" : "audio",
      file_name: body.fileName,
      mime_type: body.mimeType,
      storage_bucket: body.bucket,
      storage_path: body.objectPath,
      byte_size: body.byteSize,
      sha256: body.sha256,
      retention_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data }, { status: 201 });
}
