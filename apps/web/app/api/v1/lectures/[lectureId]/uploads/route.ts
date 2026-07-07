import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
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
  if (process.env.DEMO_MODE !== "false") {
    return NextResponse.json({
      data: {
        mode: "demo",
        bucket: "raw-audio-temp",
        objectPath,
        uploadUrl: null,
        expiresInSeconds: 3600,
        message:
          "Demo mode validates the upload contract without sending the source to cloud storage.",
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
  if (process.env.DEMO_MODE !== "false") {
    return NextResponse.json({ error: "Live uploads are disabled" }, { status: 400 });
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
