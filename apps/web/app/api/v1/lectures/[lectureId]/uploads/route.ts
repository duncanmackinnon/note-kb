import { NextResponse } from "next/server";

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
  };
  if (!body.workspaceId || !body.fileName || !body.mimeType || !body.byteSize) {
    return NextResponse.json({ error: "Missing upload metadata" }, { status: 400 });
  }

  const objectPath = `${body.workspaceId}/${lectureId}/${crypto.randomUUID()}-${body.fileName}`;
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

  return NextResponse.json(
    {
      error:
        "Supabase signed-upload creation must be configured with server credentials before disabling demo mode.",
    },
    { status: 503 },
  );
}
