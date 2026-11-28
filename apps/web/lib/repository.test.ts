import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { noteDocumentToHtml, noteDocumentToMarkdown } from "@note-kb/note-schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionSecret, signSessionToken } from "./auth/session";
import { isTrustedWorkspaceBlobUrl } from "./blob-url";
import {
  answerQuery,
  createCourse,
  createCustomClip,
  createCustomFlashcard,
  createLecture,
  deleteCourse,
  deleteCustomFlashcard,
  getLectureDetailBundle,
  getNotes,
  getStudyQueue,
  getTranscript,
  listCourses,
  listLectures,
  loadSampleLectureIntoWorkspace,
  recordStudyReview,
  registerRemoteBlobAssetForLecture,
  resolveLectureAudioSource,
  saveInkPages,
  storeUploadedFileForLecture,
  triggerLectureProcessing,
  updateCourse,
  updateTranscriptSegment,
} from "./repository";
import { readStore } from "./store/local-store";

describe("repository end-to-end persistence, isolation, search & mastery", () => {
  let tempDir = "";
  let prevDatabaseUrl: string | undefined;

  beforeEach(() => {
    prevDatabaseUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    tempDir = mkdtempSync(path.join(tmpdir(), "note-kb-repo-test-"));
    process.env.NOTE_KB_DATA_DIR = tempDir;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    delete process.env.NOTE_KB_DATA_DIR;
    if (prevDatabaseUrl !== undefined) {
      process.env.DATABASE_URL = prevDatabaseUrl;
    } else {
      delete process.env.DATABASE_URL;
    }
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("initializes non-default workspaces empty and isolates sample lecture loading per workspace", async () => {
    const freshStore = await readStore("ws-test-isolated");
    expect(freshStore.courses).toHaveLength(0);
    expect(freshStore.lectures).toHaveLength(0);

    const sampleA = await loadSampleLectureIntoWorkspace("ws-alpha");
    const sampleB = await loadSampleLectureIntoWorkspace("ws-beta");
    expect(sampleA.courseId).not.toBe(sampleB.courseId);
    expect(sampleA.lectureId).not.toBe(sampleB.lectureId);

    const coursesA = await listCourses("ws-alpha");
    const coursesB = await listCourses("ws-beta");
    expect(coursesA).toHaveLength(1);
    expect(coursesB).toHaveLength(1);
    expect(await listCourses("ws-test-isolated")).toHaveLength(0);
  });

  it("supports updating and deleting courses with cascading lecture cleanup", async () => {
    const course = await createCourse(
      {
        title: "Linear Optimization",
        code: "MATH 301",
        term: "Spring 2027",
      },
      "ws-course-crud",
    );
    const lecture = await createLecture(
      {
        courseId: course.id,
        title: "Simplex Tableaus",
      },
      "ws-course-crud",
    );

    const updated = await updateCourse(
      course.id,
      { title: "Convex & Linear Optimization", code: "MATH 302" },
      "ws-course-crud",
    );
    expect(updated?.title).toBe("Convex & Linear Optimization");
    expect(updated?.code).toBe("MATH 302");

    const deleted = await deleteCourse(course.id, "ws-course-crud");
    expect(deleted).toBe(true);
    expect(await listCourses("ws-course-crud")).toHaveLength(0);
    expect(await listLectures(undefined, "ws-course-crud")).toHaveLength(0);
    expect(await getNotes(lecture.id, "ws-course-crud")).toBeNull();
  });

  it("creates a lecture, ingests timestamped transcript, ledgers user transcript edits, and exports without em dashes", async () => {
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
        "[01:15] Professor: Remember for the midterm: a leader never overwrites [inaudible] entries in its own log, preserving Leader Append-Only.",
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

    // Inline user transcript correction preserves immutable raw evidenceText
    const targetSeg = evidenceView![2]!;
    const revised = await updateTranscriptSegment({
      lectureId: lecture.id,
      segmentId: targetSeg.id,
      speakerLabel: "Dr. Ongaro",
      correctedText:
        "Randomized election timeouts prevent perpetual split votes across follower candidates.",
    });
    expect(revised?.evidenceText).toBe(targetSeg.evidenceText);
    expect(revised?.correctedText).toContain("follower candidates");
    expect(revised?.speakerLabel).toBe("Dr. Ongaro");
    expect(revised?.revisions.length).toBeGreaterThanOrEqual(2);

    const notes = await getNotes(lecture.id);
    expect(notes).not.toBeNull();
    expect(notes!.blocks.some((b) => b.type === "reconstruction")).toBe(true);
    expect(notes!.blocks.some((b) => b.type === "examCue")).toBe(true);

    const exportedMd = noteDocumentToMarkdown(notes!);
    const exportedHtml = noteDocumentToHtml(notes!);
    expect(exportedMd).not.toContain("\u2014");
    expect(exportedHtml).not.toContain("\u2014");

    // Grounded query answers from the newly ingested Raft lecture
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

  it("creates and deletes custom flashcards alongside spaced-repetition mastery updates", async () => {
    const customCard = await createCustomFlashcard({
      courseId: "course-ml230",
      lectureId: "lecture-ml230-prompt-systems",
      conceptId: "c-ml230-chaining",
      kind: "atomic",
      front: "When does typed prompt chaining make multi-stage LLM pipelines easier to debug?",
      back: "When each stage emits an inspectable intermediate contract so failures can be localized independently.",
    });
    expect(customCard.id).toContain("fc-user-");

    const queueWithCustom = await getStudyQueue("course-ml230");
    expect(queueWithCustom.flashcards.some((fc) => fc.id === customCard.id)).toBe(true);

    const removed = await deleteCustomFlashcard("course-ml230", customCard.id);
    expect(removed).toBe(true);

    const queueAfterDelete = await getStudyQueue("course-ml230");
    expect(queueAfterDelete.flashcards.some((fc) => fc.id === customCard.id)).toBe(false);

    const targetCard = queueAfterDelete.flashcards[0]!;
    const conceptId = targetCard.conceptId!;
    const beforeState = queueAfterDelete.dueMastery.find((m) => m.conceptId === conceptId)!;

    const { updatedMastery, event } = await recordStudyReview({
      courseId: "course-ml230",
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

  it("fails closed in production when NOTE_KB_SESSION_SECRET is missing and succeeds when configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NOTE_KB_SESSION_SECRET", "");

    expect(() => getSessionSecret()).toThrow("NOTE_KB_SESSION_SECRET must be configured in production.");
    await expect(
      signSessionToken({
        workspaceId: "ws-prod-test",
        userId: null,
        email: null,
        displayName: null,
        issuedAt: Date.now(),
      }),
    ).rejects.toThrow("NOTE_KB_SESSION_SECRET must be configured in production.");

    vi.stubEnv("NOTE_KB_SESSION_SECRET", "super-secret-production-signing-key");
    expect(getSessionSecret()).toBe("super-secret-production-signing-key");
    const token = await signSessionToken({
      workspaceId: "ws-prod-test",
      userId: null,
      email: null,
      displayName: null,
      issuedAt: Date.now(),
    });
    expect(token).toContain(".");
  });

  it("validates workspace-scoped Vercel Blob URLs and blocks SSRF on remote asset registration", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_store123_secret");

    expect(
      isTrustedWorkspaceBlobUrl(
        "https://store123.public.blob.vercel-storage.com/workspaces/ws-a/lec-1/audio.opus",
        "ws-a",
        "lec-1",
      ),
    ).toBe(true);

    const rejectedUrls = [
      "http://store123.public.blob.vercel-storage.com/workspaces/ws-a/lec-1/audio.opus",
      "https://evil.com/workspaces/ws-a/lec-1/audio.opus",
      "https://evil.com/.blob.vercel-storage.com/workspaces/ws-a/lec-1/audio.opus",
      "https://otherstore.public.blob.vercel-storage.com/workspaces/ws-a/lec-1/audio.opus",
      "https://store123.public.blob.vercel-storage.com/workspaces/ws-b/lec-1/audio.opus",
      "https://store123.public.blob.vercel-storage.com/workspaces/ws-a/lec-2/audio.opus",
      "https://store123.public.blob.vercel-storage.com/workspaces/ws-a/lec-1/../ws-b/secret.txt",
      "https://user:pass@store123.public.blob.vercel-storage.com/workspaces/ws-a/lec-1/audio.opus",
    ];
    for (const badUrl of rejectedUrls) {
      expect(isTrustedWorkspaceBlobUrl(badUrl, "ws-a", "lec-1")).toBe(false);
    }

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const course = await createCourse({ title: "Security", code: "SEC 101" }, "ws-ssrf");
    const lecture = await createLecture({ courseId: course.id, title: "Threat Modeling" }, "ws-ssrf");

    await expect(
      registerRemoteBlobAssetForLecture({
        workspaceId: "ws-ssrf",
        lectureId: lecture.id,
        fileName: "transcript.vtt",
        mimeType: "text/vtt",
        byteSize: 128,
        url: "https://169.254.169.254/latest/meta-data/",
      }),
    ).rejects.toThrow("Untrusted remote asset URL");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks path traversal and cross-workspace audio clip access and strips localFilePath from bundles", async () => {
    const courseA = await createCourse({ title: "Course A", code: "A 101" }, "ws-owner-a");
    const lectureA = await createLecture({ courseId: courseA.id, title: "Lecture A" }, "ws-owner-a");
    const uploaded = await storeUploadedFileForLecture({
      workspaceId: "ws-owner-a",
      lectureId: lectureA.id,
      fileName: "recording.opus",
      mimeType: "audio/ogg",
      bytes: new Uint8Array([79, 103, 103, 83]),
    });
    expect(uploaded.audioUrl).toContain(lectureA.id);

    const clip = await createCustomClip(
      {
        lectureId: lectureA.id,
        title: "Moment 1",
        startMs: 0,
        endMs: 1000,
        transcript: "Hello",
      },
      "ws-owner-a",
    );

    const traversal = await resolveLectureAudioSource({
      workspaceId: "ws-owner-a",
      lectureId: lectureA.id,
      clipId: "../../etc/passwd",
    });
    expect(traversal).toBeNull();

    const crossWorkspaceClip = await resolveLectureAudioSource({
      workspaceId: "ws-owner-b",
      lectureId: lectureA.id,
      clipId: clip.id,
    });
    expect(crossWorkspaceClip).toBeNull();

    const bundle = await getLectureDetailBundle(lectureA.id, "ws-owner-a");
    expect(bundle).not.toBeNull();
    expect(bundle!.lecture.sourceAssets).toHaveLength(1);
    expect(bundle!.lecture.sourceAssets[0]!.localFilePath).toBeNull();
  });

  it("rejects cross-workspace mutations on lectures, ink pages, and flashcards", async () => {
    const courseA = await createCourse({ title: "Course A", code: "A 101" }, "ws-iso-a");
    const lectureA = await createLecture({ courseId: courseA.id, title: "Lecture A" }, "ws-iso-a");

    await expect(
      createLecture({ courseId: courseA.id, title: "Foreign Lecture" }, "ws-iso-b"),
    ).rejects.toThrow("Course not found");

    await expect(
      saveInkPages(
        lectureA.id,
        [
          {
            id: "ink-1",
            workspaceId: "ws-iso-b",
            lectureId: lectureA.id,
            pageNumber: 1,
            paperTemplate: "ruled",
            strokes: [],
            updatedAt: new Date().toISOString(),
          },
        ],
        "ws-iso-b",
      ),
    ).rejects.toThrow("Lecture not found");

    await expect(
      createCustomFlashcard(
        {
          courseId: courseA.id,
          kind: "atomic",
          front: "Front",
          back: "Back",
        },
        "ws-iso-b",
      ),
    ).rejects.toThrow("Course not found");
  });
});
