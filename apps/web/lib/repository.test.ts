import { describe, expect, it } from "vitest";

import { answerQuery, getTranscript } from "./repository";

describe("demo repository evidence behavior", () => {
  it("collapses side conversation only in the focused transcript", async () => {
    const evidence = await getTranscript("lecture-gradient-descent", "evidence");
    const focused = await getTranscript("lecture-gradient-descent", "focused");

    expect(evidence).not.toBeNull();
    expect(focused).not.toBeNull();
    expect(focused!.length).toBeLessThan(evidence!.length);
    expect(focused!.every((segment) => !segment.collapsedInFocusedView)).toBe(true);
  });

  it("labels reconstruction answers as non-verbatim", async () => {
    const response = await answerQuery({
      workspaceId: "workspace-demo",
      courseId: "course-ml-foundations",
      lectureId: "lecture-gradient-descent",
      mode: "reconstruction",
      question: "What happened at 43:12?",
    });

    expect(response.confidence).toBeLessThan(1);
    expect(response.limitations.join(" ")).toContain("not a verbatim recovery");
    expect(response.citations.length).toBeGreaterThan(0);
  });
});
