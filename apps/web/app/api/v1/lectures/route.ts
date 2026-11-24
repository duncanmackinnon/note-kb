import { NextResponse } from "next/server";
import { z } from "zod";

import {
  createLecture,
  isSupabaseCloudMode,
  listLectures,
} from "@/lib/repository";
import { toLectureSummary } from "@/lib/store/local-store";
import { createClient } from "@/utils/supabase/server";

const createLectureBodySchema = z.object({
  workspaceId: z.string().optional(),
  courseId: z.string().min(1),
  title: z.string().min(1).max(240),
  occurredAt: z.string().optional(),
  rawTranscriptInput: z.string().max(250_000).optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const courseId = searchParams.get("courseId") ?? undefined;

  if (isSupabaseCloudMode()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    let query = supabase
      .from("lectures")
      .select(
        "id, course_id, title, occurred_at, duration_ms, status, processing_progress, professor_confidence, topic_labels",
      )
      .order("created_at", { ascending: false });
    if (courseId) query = query.eq("course_id", courseId);
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data });
  }

  const lectures = await listLectures(courseId);
  return NextResponse.json({ data: lectures });
}

export async function POST(request: Request) {
  const parsed = createLectureBodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lecture payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;

  if (isSupabaseCloudMode()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (!body.workspaceId) {
      return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("lectures")
      .insert({
        workspace_id: body.workspaceId,
        course_id: body.courseId,
        title: body.title,
        occurred_at: body.occurredAt ?? new Date().toISOString(),
        status: "draft",
      })
      .select("id")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data }, { status: 201 });
  }

  const record = await createLecture({
    courseId: body.courseId,
    title: body.title,
    occurredAt: body.occurredAt,
    rawTranscriptInput: body.rawTranscriptInput,
  });
  return NextResponse.json({ data: toLectureSummary(record), detail: record }, { status: 201 });
}
