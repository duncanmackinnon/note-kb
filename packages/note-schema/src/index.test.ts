import { describe, expect, it } from "vitest";
import type { NoteDocument } from "@note-kb/contracts";
import {
  filterBlocksForSemanticZoom,
  formatTimestamp,
  noteDocumentToHtml,
  noteDocumentToMarkdown,
} from "./index";

describe("@note-kb/note-schema", () => {
  const sampleDocument: NoteDocument = {
    id: "note-1",
    lectureId: "lecture-1",
    title: "Test Lecture",
    theme: "academic",
    learningObjectives: ["Understand step size"],
    overview: "Overview text",
    blocks: [
      {
        id: "block-h",
        type: "heading",
        level: 2,
        text: "Section 1",
        citations: [],
      },
      {
        id: "block-def",
        type: "definition",
        term: "Gradient",
        definition: "Direction of steepest ascent.",
        citations: [],
      },
      {
        id: "block-exp",
        type: "explanation",
        title: "Details",
        text: "Detailed walkthrough.",
        citations: [],
      },
      {
        id: "block-tx",
        type: "transcriptExcerpt",
        speaker: "Professor",
        startMs: 65_000,
        text: "Exact quote from audio.",
        citations: [],
      },
      {
        id: "block-1",
        type: "reconstruction",
        body: "The omitted term was probably the learning rate.",
        confidence: 0.78,
        citations: [],
      },
    ],
    glossary: [],
    exercises: [],
    summary: ["Key takeaway"],
    prerequisites: [],
    followUpTopics: [],
    version: 1,
  };

  it("marks semantic reconstructions explicitly in Markdown and HTML", () => {
    const md = noteDocumentToMarkdown(sampleDocument);
    expect(md).toContain("Contextual reconstruction");
    expect(md).toContain("78% confidence");
    expect(md).toContain("not verbatim speech");

    const html = noteDocumentToHtml(sampleDocument);
    expect(html).toContain("note-block-reconstruction");
    expect(html).toContain("<strong>Gradient.</strong>");
  });

  it("filters note blocks across semantic zoom levels", () => {
    expect(filterBlocksForSemanticZoom(sampleDocument.blocks, "summary").map((b) => b.id)).toEqual([
      "block-h",
      "block-def",
      "block-1",
    ]);
    expect(filterBlocksForSemanticZoom(sampleDocument.blocks, "standard").map((b) => b.id)).toEqual([
      "block-h",
      "block-def",
      "block-exp",
      "block-1",
    ]);
    expect(filterBlocksForSemanticZoom(sampleDocument.blocks, "deep")).toHaveLength(5);
  });

  it("formats timestamps cleanly for minutes and hours", () => {
    expect(formatTimestamp(65_000)).toBe("1:05");
    expect(formatTimestamp(3_665_000)).toBe("1:01:05");
  });
});
