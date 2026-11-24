import { describe, expect, it } from "vitest";
import {
  audioClipManifestSchema,
  inkPageSchema,
  studyReviewRequestSchema,
} from "./index";

describe("@note-kb/contracts", () => {
  it("accepts both relative and absolute URLs on audioClipManifestSchema", () => {
    const parsed = audioClipManifestSchema.parse({
      id: "clip-1",
      lectureId: "lecture-1",
      title: "Opening moment",
      startMs: 100,
      endMs: 14_000,
      speakerId: "speaker-1",
      transcript: "Prompt engineering matters.",
      localObjectKey: null,
      cloudUrl: "/demo/sample/capability-boundary-intro.opus",
      checksum: "sha256:test",
      conceptIds: [],
      evidence: [],
    });
    expect(parsed.cloudUrl).toBe("/demo/sample/capability-boundary-intro.opus");
  });

  it("applies defaults for multi-page ink notebooks and study reviews", () => {
    const page = inkPageSchema.parse({
      id: "page-1",
      workspaceId: "ws-1",
      lectureId: "lec-1",
      strokes: [
        {
          id: "stroke-1",
          tool: "pen",
          color: "#1e3a8a",
          width: 2.4,
          points: [{ x: 0.25, y: 0.5, pressure: 0.7, tOffsetMs: 12 }],
          createdAt: "2026-10-29T14:00:00.000Z",
          lectureTimestampMs: 42_000,
          anchors: [],
        },
      ],
      updatedAt: "2026-10-29T14:00:00.000Z",
    });
    expect(page.pageNumber).toBe(1);
    expect(page.paperTemplate).toBe("ruled");

    const review = studyReviewRequestSchema.parse({
      courseId: "course-1",
      itemType: "flashcard",
      itemId: "fc-1",
      conceptIds: ["concept-1"],
      rating: "good",
    });
    expect(review.usedHint).toBe(false);
  });
});
