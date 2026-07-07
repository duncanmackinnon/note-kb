import { describe, expect, it } from "vitest";
import { inferProfessor } from "./index";

describe("inferProfessor", () => {
  it("accepts a dominant instructional speaker", () => {
    const result = inferProfessor([
      {
        speakerId: "prof",
        speakingShare: 0.92,
        averageTurnDurationScore: 0.9,
        temporalCoverage: 0.95,
        instructionalLanguage: 0.95,
        responseToQuestionPattern: 0.9,
        courseTerminologyDensity: 0.9,
        historicalVoiceSimilarity: 0.8,
      },
      {
        speakerId: "student",
        speakingShare: 0.08,
        averageTurnDurationScore: 0.1,
        temporalCoverage: 0.2,
        instructionalLanguage: 0.05,
        responseToQuestionPattern: 0.1,
        courseTerminologyDensity: 0.2,
        historicalVoiceSimilarity: 0,
      },
    ]);

    expect(result?.speakerId).toBe("prof");
    expect(result?.accepted).toBe(true);
    expect(result?.role).toBe("professor");
  });

  it("keeps attribution tentative when speakers are close", () => {
    const result = inferProfessor([
      {
        speakerId: "a",
        speakingShare: 0.55,
        averageTurnDurationScore: 0.7,
        temporalCoverage: 0.8,
        instructionalLanguage: 0.8,
        responseToQuestionPattern: 0.7,
        courseTerminologyDensity: 0.8,
        historicalVoiceSimilarity: 0,
      },
      {
        speakerId: "b",
        speakingShare: 0.45,
        averageTurnDurationScore: 0.6,
        temporalCoverage: 0.75,
        instructionalLanguage: 0.7,
        responseToQuestionPattern: 0.6,
        courseTerminologyDensity: 0.7,
        historicalVoiceSimilarity: 0,
      },
    ]);

    expect(result?.accepted).toBe(false);
    expect(result?.role).toBe("likely_professor");
  });
});
