import type { AudioClipManifest, NoteDocument, TranscriptSegment } from "@note-kb/contracts";
import { describe, expect, it } from "vitest";

import {
  buildInkEvidenceAnchors,
  findHitStroke,
  summarizeInkAnchors,
} from "./ink-linking";

const fixtureDurationMs = 2_400_000;

const fixtureNotes: Pick<NoteDocument, "blocks"> = {
  blocks: [
    {
      id: "block-definition",
      type: "definition",
      term: "Gradient Descent",
      definition: "First-order iterative descent along negative gradient.",
      citations: [
        {
          id: "cite-def",
          sourceType: "audio",
          sourceId: "lec-1",
          label: "12:00",
          startMs: 12 * 60_000,
        },
      ],
    },
    {
      id: "block-mid",
      type: "explanation",
      text: "Smoothness controls local curvature.",
      citations: [
        {
          id: "cite-mid",
          sourceType: "audio",
          sourceId: "lec-1",
          label: "24:00",
          startMs: 24 * 60_000,
        },
      ],
    },
    {
      id: "block-clip",
      type: "audioClip",
      clipId: "clip-learning-rate",
      caption: "Step size stability intuition",
      citations: [
        {
          id: "cite-clip",
          sourceType: "audio",
          sourceId: "lec-1",
          label: "36:00",
          startMs: 36 * 60_000,
        },
      ],
    },
  ],
};

const fixtureTranscript: TranscriptSegment[] = [
  {
    id: "seg-1",
    lectureId: "lec-1",
    speakerId: "spk-prof",
    speakerLabel: "Professor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 11 * 60_000,
    endMs: 13 * 60_000,
    evidenceText: "We step opposite the gradient.",
    correctedText: "We step opposite the gradient.",
    focusedText: "We step opposite the gradient.",
    confidence: 0.96,
    speakerConfidence: 0.97,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [],
  },
  {
    id: "seg-2",
    lectureId: "lec-1",
    speakerId: "spk-prof",
    speakerLabel: "Professor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 35 * 60_000,
    endMs: 38 * 60_000,
    evidenceText: "Choose eta below 2 over L.",
    correctedText: "Choose eta below 2 / L.",
    focusedText: "Choose eta below 2 / L.",
    confidence: 0.95,
    speakerConfidence: 0.97,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [],
  },
];

const fixtureClips: AudioClipManifest[] = [
  {
    id: "clip-gradient-direction",
    lectureId: "lec-1",
    title: "Gradient direction",
    startMs: 11 * 60_000,
    endMs: 13 * 60_000,
    speakerId: "spk-prof",
    transcript: "We step opposite the gradient.",
    localObjectKey: null,
    cloudUrl: "/demo/sample/capability-boundary-intro.opus",
    checksum: "sha256-1",
    conceptIds: [],
    evidence: [],
  },
  {
    id: "clip-learning-rate",
    lectureId: "lec-1",
    title: "Learning rate bound",
    startMs: 35 * 60_000,
    endMs: 38 * 60_000,
    speakerId: "spk-prof",
    transcript: "Choose eta below 2 / L.",
    localObjectKey: null,
    cloudUrl: "/demo/sample/oversight-failure.opus",
    checksum: "sha256-2",
    conceptIds: [],
    evidence: [],
  },
];

describe("ink evidence linking & geometric hit testing", () => {
  it("links page-positioned ink to the nearest generated note and source audio", () => {
    const anchors = buildInkEvidenceAnchors({
      y: 0.12,
      lectureDurationMs: fixtureDurationMs,
      notes: fixtureNotes,
      transcript: fixtureTranscript,
      clips: fixtureClips,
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
      lectureDurationMs: fixtureDurationMs,
      notes: fixtureNotes,
      transcript: fixtureTranscript,
      clips: fixtureClips,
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
      lectureDurationMs: fixtureDurationMs,
      notes: fixtureNotes,
      transcript: fixtureTranscript,
      clips: fixtureClips,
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
      lectureDurationMs: fixtureDurationMs,
      notes: fixtureNotes,
      transcript: fixtureTranscript,
      clips: fixtureClips,
    });

    const summary = summarizeInkAnchors([{ anchors }, { anchors }]);

    expect(summary.find((anchor) => anchor.targetId === "clip-learning-rate")).toEqual(
      expect.objectContaining({ strokeCount: 2 }),
    );
  });

  it("hit-tests strokes accurately along polyline segments", () => {
    const stroke = {
      id: "s-1",
      tool: "pen" as const,
      color: "#111827",
      width: 2.2,
      points: [
        { x: 0.1, y: 0.2, pressure: 0.5 },
        { x: 0.5, y: 0.2, pressure: 0.5 },
      ],
      createdAt: "2026-10-29T10:00:00.000Z",
      lectureTimestampMs: 64_100,
      anchors: [],
    };
    expect(findHitStroke([stroke], 0.3, 0.205, 0.02)?.id).toBe("s-1");
    expect(findHitStroke([stroke], 0.3, 0.4, 0.02)).toBeNull();
  });
});
