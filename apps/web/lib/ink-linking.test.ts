import { describe, expect, it } from "vitest";

import { demoClips, demoLecture, demoNotes, demoTranscript } from "./demo-data";
import { buildInkEvidenceAnchors, summarizeInkAnchors } from "./ink-linking";

describe("ink evidence linking", () => {
  it("links page-positioned ink to the nearest generated note and source audio", () => {
    const anchors = buildInkEvidenceAnchors({
      y: 0.18,
      lectureDurationMs: demoLecture.durationMs,
      notes: demoNotes,
      transcript: demoTranscript,
      clips: demoClips,
    });

    expect(anchors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "note_block",
          targetId: "block-definition",
        }),
        expect.objectContaining({
          kind: "audio_clip",
          targetId: "clip-gradient-direction",
        }),
      ]),
    );
  });

  it("links bottom-of-page ink to the saved learning-rate audio moment", () => {
    const anchors = buildInkEvidenceAnchors({
      y: 0.94,
      lectureDurationMs: demoLecture.durationMs,
      notes: demoNotes,
      transcript: demoTranscript,
      clips: demoClips,
    });

    expect(anchors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "note_block",
          targetId: "block-clip",
        }),
        expect.objectContaining({
          kind: "audio_clip",
          targetId: "clip-learning-rate",
        }),
      ]),
    );
  });

  it("prefers an explicit recording timestamp over page position", () => {
    const anchors = buildInkEvidenceAnchors({
      y: 0.94,
      timestampMs: 12 * 60_000,
      lectureDurationMs: demoLecture.durationMs,
      notes: demoNotes,
      transcript: demoTranscript,
      clips: demoClips,
    });

    expect(anchors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "audio_clip",
          targetId: "clip-gradient-direction",
        }),
      ]),
    );
  });

  it("summarizes repeated anchors by stroke count", () => {
    const anchors = buildInkEvidenceAnchors({
      y: 0.94,
      lectureDurationMs: demoLecture.durationMs,
      notes: demoNotes,
      transcript: demoTranscript,
      clips: demoClips,
    });

    const summary = summarizeInkAnchors([
      { anchors },
      { anchors },
    ]);

    expect(summary.find((anchor) => anchor.targetId === "clip-learning-rate")).toEqual(
      expect.objectContaining({ strokeCount: 2 }),
    );
  });
});
