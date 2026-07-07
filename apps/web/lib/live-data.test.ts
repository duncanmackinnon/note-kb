import { describe, expect, it } from "vitest";

import { mapLiveWorkspaceRows } from "./live-data-model";

describe("live workspace data mapping", () => {
  it("keeps the full transcript while exposing only a short preview", () => {
    const workspace = mapLiveWorkspaceRows({
      workspace: { id: "workspace-1", name: "Live workspace" },
      courses: [{ id: "course-1", title: "Course", code: "C101", term: null }],
      lectures: [
        {
          id: "lecture-1",
          course_id: "course-1",
          title: "Long lecture",
          occurred_at: null,
          duration_ms: 600_000,
          status: "ready",
          processing_progress: 1,
          topic_labels: [],
        },
      ],
      assets: [],
      runs: [],
      segments: [
        segmentRow("segment-5", 4, 500_000, 520_000),
        segmentRow("segment-1", 0, 0, 91_000),
        segmentRow("segment-4", 3, 360_000, 420_000),
        segmentRow("segment-2", 1, 91_000, 120_000),
        segmentRow("segment-3", 2, 240_000, 300_000),
      ],
    });

    const lecture = workspace.lectures[0];
    expect(lecture?.transcriptSegmentCount).toBe(5);
    expect(lecture?.transcriptSegments.map((segment) => segment.id)).toEqual([
      "segment-1",
      "segment-2",
      "segment-3",
      "segment-4",
      "segment-5",
    ]);
    expect(lecture?.transcriptPreview).toHaveLength(4);
    expect(lecture?.transcriptEndMs).toBe(520_000);
  });
});

function segmentRow(id: string, sequence: number, startMs: number, endMs: number) {
  return {
    id,
    lecture_id: "lecture-1",
    sequence,
    start_ms: startMs,
    end_ms: endMs,
    evidence_text: `raw ${sequence}`,
    corrected_text: `corrected ${sequence}`,
    focused_text: `focused ${sequence}`,
    turn_kind: "lecture",
    confidence: 0.9,
    collapsed_in_focused_view: false,
    speakers: { label: "Professor", role: "professor" },
  };
}
