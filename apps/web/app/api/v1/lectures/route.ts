import { lectureSummarySchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { listLectures } from "@/lib/repository";
import { createClient } from "@/utils/supabase/server";

export async function GET() {
  if (process.env.DEMO_MODE === "false") {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const { data, error } = await supabase
      .from("lectures")
      .select(
        "id, course_id, title, occurred_at, duration_ms, status, processing_progress, professor_confidence, topic_labels",
      )
      .order("created_at", { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data });
  }

  const lectures = await listLectures();
  return NextResponse.json({ data: lectures });
}

export async function POST(request: Request) {
  const body = (await request.json()) as Record<string, unknown>;
  const now = new Date().toISOString();
  if (process.env.DEMO_MODE === "false") {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (
      typeof body.workspaceId !== "string" ||
      typeof body.courseId !== "string" ||
      typeof body.title !== "string"
    ) {
      return NextResponse.json({ error: "Invalid lecture" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("lectures")
      .insert({
        workspace_id: body.workspaceId,
        course_id: body.courseId,
        title: body.title,
        occurred_at: typeof body.occurredAt === "string" ? body.occurredAt : now,
        status: "draft",
      })
      .select("id")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data }, { status: 201 });
  }

  const lecture = lectureSummarySchema.parse({
    id: crypto.randomUUID(),
    courseId: body.courseId,
    title: body.title,
    occurredAt: body.occurredAt ?? now,
    durationMs: body.durationMs ?? 1,
    status: "draft",
    processingProgress: 0,
    professorLabel: null,
    professorConfidence: null,
    topicLabels: [],
  });
  return NextResponse.json({ data: lecture }, { status: 201 });
}
