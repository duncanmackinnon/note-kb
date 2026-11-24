import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  answerQuery,
  createCourse,
  createLecture,
  getNotes,
  getStudyQueue,
  getTranscript,
  recordStudyReview,
  saveInkPages,
  triggerLectureProcessing,
} from "./repository";

describe("repository end-to-end persistence, ingestion, search & mastery", () => {
  let tempDir = "";

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), "note-kb-repo-test-"));
    process.env.NOTE_KB_DATA_DIR = tempDir;
  });

  afterEach(() => {
    delete process.env.NOTE_KB_DATA_DIR;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("creates a course and lecture, ingests timestamped transcript with obscured interval, and answers grounded queries", async () => {
    const course = await createCourse({
      title: "Distributed Systems",
      code: "CS 244B",
      term: "Autumn 2026",
    });

    const lecture = await createLecture({
      courseId: course.id,
      title: "Raft Leader Election & Split Votes",
      rawTranscriptInput: [
        "[00:10] Professor: Raft Consensus is defined as a replicated state machine protocol separating leader election from log replication.",
        "[00:32] Student: Hey, can I borrow a charger before lunch?",
        "[00:48] Professor: Randomized election timeouts prevent perpetual split votes when two followers become candidates simultaneously.",
        "[01:15] Professor: Remember for the midterm: a leader never overwrites [inaudible] entries in its own log—this is the Leader Append-Only property.",
      ].join("\n"),
    });

    await saveInkPages(lecture.id, [
      {
        id: "ink-p1",
        workspaceId: "ws-local-notebook",
        lectureId: lecture.id,
        pageNumber: 1,
        paperTemplate: "cornell",
        strokes: [
          {
            id: "stroke-1",
            tool: "pen",
            color: "#1e3a8a",
            width: 2.2,
            points: [
              { x: 0.2, y: 0.3, pressure: 0.7 },
              { x: 0.4, y: 0.32, pressure: 0.8 },
            ],
            createdAt: new Date().toISOString(),
            lectureTimestampMs: 49_000,
            anchors: [],
          },
        ],
        updatedAt: new Date().toISOString(),
      },
    ]);

    const result = await triggerLectureProcessing(lecture.id);
    expect(result.status).toBe("ready");
    expect(result.segmentCount).toBe(4);

    // Focused view collapses administrative logistics turn
    const evidenceView = await getTranscript(lecture.id, "evidence");
    const focusedView = await getTranscript(lecture.id, "focused");
    expect(evidenceView).toHaveLength(4);
    expect(focusedView).toHaveLength(3);

    const notes = await getNotes(lecture.id);
    expect(notes).not.toBeNull();
    expect(notes!.blocks.some((b) => b.type === "reconstruction")).toBe(true);
    expect(notes!.blocks.some((b) => b.type === "examCue")).toBe(true);

    // Grounded query answers from the newly ingested Raft lecture, NOT canned gradient descent!
    const explanation = await answerQuery({
      workspaceId: "ws-local-notebook",
      courseId: course.id,
      lectureId: lecture.id,
      mode: "explain",
      question: "How does Raft prevent split votes?",
    });
    expect(explanation.answer.toLowerCase()).toContain("election timeout");
    expect(explanation.citations.length).toBeGreaterThan(0);

    // Reconstruction mode explicitly surfaces the obscured [inaudible] segment
    const reconAnswer = await answerQuery({
      workspaceId: "ws-local-notebook",
      courseId: course.id,
      lectureId: lecture.id,
      mode: "reconstruction",
      question: "What was obscured around 1:15?",
    });
    expect(reconAnswer.answer).toContain("SEMANTIC_RECONSTRUCTION");
    expect(reconAnswer.limitations.length).toBeGreaterThan(0);
  });

  it("updates spaced-repetition mastery and study events when reviewing flashcards", async () => {
    const queueBefore = await getStudyQueue("course-cs230");
    expect(queueBefore.flashcards.length).toBeGreaterThan(0);
    const targetCard = queueBefore.flashcards[0]!;
    const conceptId = targetCard.conceptId!;
    const beforeState = queueBefore.dueMastery.find((m) => m.conceptId === conceptId)!;

    const { updatedMastery, event } = await recordStudyReview({
      courseId: "course-cs230",
      lectureId: targetCard.lectureId ?? undefined,
      itemType: "flashcard",
      itemId: targetCard.id,
      conceptIds: [conceptId],
      rating: "easy",
      usedHint: false,
    });

    expect(event.itemId).toBe(targetCard.id);
    expect(updatedMastery[0]!.mastery).toBeGreaterThan(beforeState.mastery);
    expect(updatedMastery[0]!.lastReviewedAt).not.toBeNull();
  });

  it("uses os.tmpdir() for storage when running on Vercel without NOTE_KB_DATA_DIR", async () => {
    const prevDir = process.env.NOTE_KB_DATA_DIR;
    const prevVercel = process.env.VERCEL;
    try {
      delete process.env.NOTE_KB_DATA_DIR;
      process.env.VERCEL = "1";
      const { getDataDir } = await import("./store/local-store");
      expect(getDataDir()).toBe(path.join(tmpdir(), "note-kb-data"));
    } finally {
      if (prevDir !== undefined) process.env.NOTE_KB_DATA_DIR = prevDir;
      else delete process.env.NOTE_KB_DATA_DIR;
      if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
      else delete process.env.VERCEL;
    }
  });
});
