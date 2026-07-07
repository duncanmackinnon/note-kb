import { describe, expect, it } from "vitest";
import type { NoteDocument } from "@note-kb/contracts";
import { noteDocumentToMarkdown } from "./index";

describe("noteDocumentToMarkdown", () => {
  it("marks semantic reconstructions explicitly", () => {
    const document: NoteDocument = {
      id: "note-1",
      lectureId: "lecture-1",
      title: "Test",
      theme: "academic",
      learningObjectives: [],
      overview: "Overview",
      blocks: [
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
      summary: [],
      prerequisites: [],
      followUpTopics: [],
      version: 1,
    };

    expect(noteDocumentToMarkdown(document)).toContain("Contextual reconstruction");
    expect(noteDocumentToMarkdown(document)).toContain("78% confidence");
  });
});
