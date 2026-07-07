import "server-only";

import {
  mapLiveWorkspaceRows,
  type CourseRow,
  type LectureRow,
  type LiveWorkspaceData,
  type ProcessingRunRow,
  type SourceAssetRow,
  type TranscriptSegmentRow,
} from "@/lib/live-data-model";
import { createClient } from "@/utils/supabase/server";

export type {
  LiveCourse,
  LiveLecture,
  LiveTranscriptSegment,
  LiveWorkspaceData,
} from "@/lib/live-data-model";

type MembershipRow = {
  workspace_id: string;
  workspaces: { id: string; name: string } | { id: string; name: string }[] | null;
};

export async function loadLiveWorkspace(): Promise<LiveWorkspaceData | null> {
  const supabase = await createClient();
  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id, workspaces(id, name)")
    .limit(1)
    .maybeSingle();

  if (membershipError) throw membershipError;
  if (!membership) return null;

  const row = membership as MembershipRow;
  const workspace = Array.isArray(row.workspaces)
    ? row.workspaces[0]
    : row.workspaces;
  if (!workspace) return null;

  const [{ data: courses, error: coursesError }, { data: lectures, error: lecturesError }] =
    await Promise.all([
      supabase
        .from("courses")
        .select("id, title, code, term")
        .eq("workspace_id", workspace.id)
        .order("created_at"),
      supabase
        .from("lectures")
        .select(
          "id, course_id, title, occurred_at, duration_ms, status, processing_progress, topic_labels",
        )
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: false }),
    ]);

  if (coursesError) throw coursesError;
  if (lecturesError) throw lecturesError;

  const lectureIds = (lectures ?? []).map((lecture) => lecture.id);
  const [{ data: assets }, { data: runs }, { data: segments }] = lectureIds.length
    ? await Promise.all([
        supabase
          .from("source_assets")
          .select("id, lecture_id, file_name, byte_size, created_at")
          .in("lecture_id", lectureIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("processing_runs")
          .select("id, lecture_id, status, current_stage, error, created_at")
          .in("lecture_id", lectureIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("transcript_segments")
          .select(
            "id, lecture_id, sequence, start_ms, end_ms, evidence_text, corrected_text, focused_text, turn_kind, confidence, collapsed_in_focused_view, speakers(label, role)",
          )
          .in("lecture_id", lectureIds)
          .order("lecture_id", { ascending: true })
          .order("sequence", { ascending: true }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  return mapLiveWorkspaceRows({
    workspace,
    courses: (courses ?? []) as CourseRow[],
    lectures: (lectures ?? []) as LectureRow[],
    assets: (assets ?? []) as SourceAssetRow[],
    runs: (runs ?? []) as ProcessingRunRow[],
    segments: (segments ?? []) as TranscriptSegmentRow[],
  });
}
