import type {
  QueryRequest,
  QueryResponse,
  TranscriptView,
} from "@note-kb/contracts";
import {
  demoClips,
  demoConceptEdges,
  demoConcepts,
  demoLecture,
  demoMastery,
  demoNotes,
  demoTranscript,
} from "./demo-data";

export async function listLectures() {
  return [demoLecture];
}

export async function getLecture(lectureId: string) {
  return lectureId === demoLecture.id ? demoLecture : null;
}

export async function getTranscript(lectureId: string, view: TranscriptView) {
  if (lectureId !== demoLecture.id) return null;
  return demoTranscript
    .filter((segment) => view !== "focused" || !segment.collapsedInFocusedView)
    .map((segment) => ({
      ...segment,
      displayText:
        view === "evidence"
          ? segment.evidenceText
          : view === "corrected"
            ? segment.correctedText
            : segment.focusedText,
    }));
}

export async function getNotes(lectureId: string) {
  return lectureId === demoLecture.id ? demoNotes : null;
}

export async function getClips(lectureId: string) {
  return lectureId === demoLecture.id ? demoClips : [];
}

export async function getConceptGraph(courseId: string) {
  if (courseId !== demoLecture.courseId) return { concepts: [], edges: [] };
  return { concepts: demoConcepts, edges: demoConceptEdges };
}

export async function getStudyQueue() {
  return demoMastery
    .filter((state) => state.mastery < 0.7)
    .sort((a, b) => a.mastery - b.mastery);
}

export async function answerQuery(request: QueryRequest): Promise<QueryResponse> {
  const question = request.question.toLowerCase();
  if (request.mode === "reconstruction" || question.includes("43:")) {
    const reconstruction = demoTranscript.find((segment) => segment.reconstruction)?.reconstruction;
    return {
      answer:
        reconstruction?.bestInterpretation ??
        "The interval could not be reconstructed reliably.",
      confidence: reconstruction?.confidence ?? 0.2,
      limitations: [
        "This is a semantic reconstruction, not a verbatim recovery of the professor’s words.",
      ],
      citations: reconstruction?.evidence ?? [],
      relatedConceptIds: ["concept-smoothness", "concept-learning-rate"],
      clipIds: [],
      followUps: [
        "Show the acoustic alternatives.",
        "Explain the descent lemma used on slide 14.",
      ],
    };
  }

  if (request.mode === "study_coach" || question.includes("study")) {
    return {
      answer:
        "Prioritize L-smoothness and optimization stability. Your gradient definition is strong, but the connection from smoothness to the safe learning-rate range is still weak. Complete the overshooting diagnosis problem, then review the 79:32 audio cue.",
      confidence: 0.91,
      limitations: [
        "The plan uses demonstrated mastery and lecture emphasis; it does not predict guaranteed exam content.",
      ],
      citations: [
        timestampEvidence("query-study-1", "Explicit professor cue · 79:32", 4_772_000, 4_822_000),
      ],
      relatedConceptIds: ["concept-smoothness", "concept-stability", "concept-learning-rate"],
      clipIds: ["clip-learning-rate"],
      followUps: [
        "Give me a 20-minute review session.",
        "Quiz me on learning-rate stability.",
      ],
    };
  }

  return {
    answer:
      "The negative gradient is used because the gradient points in the direction of steepest local increase. Moving in the opposite direction gives a local descent direction. The learning rate then controls how far the algorithm moves along that direction.",
    confidence: 0.96,
    limitations: [],
    citations: [
      timestampEvidence("query-ev-1", "Professor explanation · 7:12", 432_000, 474_000),
    ],
    relatedConceptIds: ["concept-gradient", "concept-negative-gradient", "concept-learning-rate"],
    clipIds: ["clip-gradient-direction"],
    followUps: [
      "Why can the learning rate make the procedure unstable?",
      "Show this geometrically.",
    ],
  };
}

function timestampEvidence(id: string, label: string, startMs: number, endMs: number) {
  return {
    id,
    sourceType: "transcript" as const,
    sourceId: demoLecture.id,
    label,
    startMs,
    endMs,
  };
}
