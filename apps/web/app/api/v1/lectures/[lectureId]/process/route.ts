import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextResponse } from "next/server";

import {
  getLectureDetailBundle,
  isSupabaseCloudMode,
  triggerLectureProcessing,
} from "@/lib/repository";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;

  if (isSupabaseCloudMode()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { data: lecture, error: lectureError } = await supabase
      .from("lectures")
      .select("id, workspace_id, course_id")
      .eq("id", lectureId)
      .maybeSingle();
    if (lectureError || !lecture) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }
    const { data: asset, error: assetError } = await supabase
      .from("source_assets")
      .select("id, storage_bucket, storage_path, file_name")
      .eq("lecture_id", lectureId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (assetError || !asset) {
      return NextResponse.json(
        { error: "Upload a source file before processing" },
        { status: 400 },
      );
    }

    const admin = createAdminClient();
    const idempotencyKey = `${lectureId}:${asset.id}:pipeline-v1`;
    const { data: existingRun } = await admin
      .from("processing_runs")
      .select("id, status, current_stage")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existingRun && ["queued", "running", "completed"].includes(existingRun.status)) {
      return NextResponse.json(
        {
          data: {
            runId: existingRun.id,
            status: existingRun.status,
            currentStage: existingRun.current_stage,
            idempotentReplay: true,
          },
        },
        { status: 202 },
      );
    }

    const { data: signedSource, error: signedSourceError } = await admin.storage
      .from(asset.storage_bucket)
      .createSignedUrl(asset.storage_path, 24 * 60 * 60);
    if (signedSourceError) {
      return NextResponse.json({ error: signedSourceError.message }, { status: 500 });
    }

    const { data: createdRun, error: runError } = await admin
      .from("processing_runs")
      .upsert(
        {
          workspace_id: lecture.workspace_id,
          lecture_id: lectureId,
          workflow_version: "pipeline-v1",
          status: "queued",
          current_stage: null,
          completed_at: null,
          error: null,
          idempotency_key: idempotencyKey,
        },
        { onConflict: "idempotency_key" },
      )
      .select("id")
      .single();
    if (runError || !createdRun) {
      return NextResponse.json(
        { error: runError?.message ?? "Failed to create processing run" },
        { status: 500 },
      );
    }

    const { error: queueError } = await admin.rpc("enqueue_lecture_processing", {
      message: {
        workspace_id: lecture.workspace_id,
        course_id: lecture.course_id,
        lecture_id: lectureId,
        processing_run_id: createdRun.id,
        source_download_url: signedSource.signedUrl,
        source_file_name: asset.file_name,
        work_dir: join(tmpdir(), "note-kb-worker", lectureId, createdRun.id),
        language: "en",
        vocabulary: [],
      },
    });
    if (queueError) {
      await admin
        .from("processing_runs")
        .update({ status: "failed", error: { message: queueError.message } })
        .eq("id", createdRun.id);
      return NextResponse.json({ error: queueError.message }, { status: 500 });
    }
    await admin
      .from("lectures")
      .update({ status: "queued", processing_progress: 0 })
      .eq("id", lectureId);

    return NextResponse.json(
      {
        data: {
          runId: createdRun.id,
          taskQueue: "lecture_processing",
          status: "queued",
          idempotentReplay: false,
        },
      },
      { status: 202 },
    );
  }

  try {
    const result = await triggerLectureProcessing(lectureId);
    if (result.status === "failed") {
      return NextResponse.json(
        { error: result.error ?? "Processing failed", data: result },
        { status: 400 },
      );
    }
    const bundle = await getLectureDetailBundle(lectureId);
    return NextResponse.json({
      data: {
        status: result.status,
        segmentCount: result.segmentCount,
        clipCount: result.clipCount,
        conceptCount: result.conceptCount,
        bundle,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lecture not found" },
      { status: 404 },
    );
  }
}
