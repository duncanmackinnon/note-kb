import type {
  AudioClipManifest,
  Concept,
  ConceptEdge,
  LectureSummary,
  MasteryState,
  NoteDocument,
  TranscriptSegment,
} from "@note-kb/contracts";

const lectureId = "lecture-gradient-descent";
const courseId = "course-ml-foundations";

const timestampEvidence = (
  id: string,
  label: string,
  startMs: number,
  endMs: number,
) => ({
  id,
  sourceType: "transcript" as const,
  sourceId: lectureId,
  label,
  startMs,
  endMs,
});

export const demoLecture: LectureSummary = {
  id: lectureId,
  courseId,
  title: "Gradient Descent, Learning Rates & Convergence",
  occurredAt: "2026-06-17T14:00:00.000Z",
  durationMs: 5_184_000,
  status: "ready",
  processingProgress: 1,
  professorLabel: "Professor Chen",
  professorConfidence: 0.96,
  topicLabels: ["gradient descent", "convergence", "learning rate", "optimization"],
};

export const demoTranscript: TranscriptSegment[] = [
  {
    id: "segment-1",
    lectureId,
    speakerId: "speaker-prof",
    speakerLabel: "Professor Chen",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 52_000,
    endMs: 78_000,
    evidenceText:
      "Today we're going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
    correctedText:
      "Today, we’re going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
    focusedText:
      "Today, we’re going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
    confidence: 0.98,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [
      {
        id: "revision-1",
        segmentId: "segment-1",
        originalText:
          "Today we're going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
        revisedText:
          "Today, we’re going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
        reason: "punctuation",
        confidence: 0.99,
        evidence: [timestampEvidence("ev-1", "Lecture 8 · 0:52", 52_000, 78_000)],
      },
    ],
    reconstruction: null,
    evidence: [timestampEvidence("ev-1", "Lecture 8 · 0:52", 52_000, 78_000)],
  },
  {
    id: "segment-2",
    lectureId,
    speakerId: "speaker-prof",
    speakerLabel: "Professor Chen",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 432_000,
    endMs: 474_000,
    evidenceText:
      "The gradient points in the direction of steepest increase, so the negative gradient is the local direction of steepest decrease.",
    correctedText:
      "The gradient points in the direction of steepest increase, so the negative gradient is the local direction of steepest decrease.",
    focusedText:
      "The gradient points in the direction of steepest increase, so the negative gradient is the local direction of steepest decrease.",
    confidence: 0.97,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [timestampEvidence("ev-2", "Lecture 8 · 7:12", 432_000, 474_000)],
  },
  {
    id: "segment-3",
    lectureId,
    speakerId: "speaker-student-a",
    speakerLabel: "Student",
    speakerRole: "student",
    turnKind: "relevant_question",
    startMs: 1_124_000,
    endMs: 1_134_000,
    evidenceText: "Why doesn't making the learning rate bigger always make it faster?",
    correctedText: "Why doesn’t making the learning rate bigger always make it faster?",
    focusedText: "Why doesn’t making the learning rate bigger always make it faster?",
    confidence: 0.95,
    speakerConfidence: 0.92,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [timestampEvidence("ev-3", "Student question · 18:44", 1_124_000, 1_134_000)],
  },
  {
    id: "segment-4",
    lectureId,
    speakerId: "speaker-prof",
    speakerLabel: "Professor Chen",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 1_136_000,
    endMs: 1_196_000,
    evidenceText:
      "Because you can jump across the valley. If the rate is too large the iterates overshoot, then overshoot again, and the error can grow instead of shrink.",
    correctedText:
      "Because you can jump across the valley. If the learning rate is too large, the iterates overshoot, then overshoot again, and the error can grow instead of shrink.",
    focusedText:
      "Because you can jump across the valley. If the learning rate is too large, the iterates overshoot repeatedly, and the error can grow instead of shrink.",
    confidence: 0.96,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [
      {
        id: "revision-4",
        segmentId: "segment-4",
        originalText: "If the rate is too large",
        revisedText: "If the learning rate is too large",
        reason: "terminology",
        confidence: 0.98,
        evidence: [timestampEvidence("ev-4", "Professor response · 18:56", 1_136_000, 1_196_000)],
      },
    ],
    reconstruction: null,
    evidence: [timestampEvidence("ev-4", "Professor response · 18:56", 1_136_000, 1_196_000)],
  },
  {
    id: "segment-5",
    lectureId,
    speakerId: "speaker-student-b",
    speakerLabel: "Side conversation",
    speakerRole: "student",
    turnKind: "side_conversation",
    startMs: 2_581_000,
    endMs: 2_595_000,
    evidenceText: "Did you finish the assignment? I couldn't get question four.",
    correctedText: "Did you finish the assignment? I couldn’t get question four.",
    focusedText: null,
    confidence: 0.9,
    speakerConfidence: 0.87,
    overlapped: true,
    collapsedInFocusedView: true,
    revisions: [],
    reconstruction: null,
    evidence: [timestampEvidence("ev-5", "Side conversation · 43:01", 2_581_000, 2_595_000)],
  },
  {
    id: "segment-6",
    lectureId,
    speakerId: "speaker-prof",
    speakerLabel: "Professor Chen",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 2_579_000,
    endMs: 2_617_000,
    evidenceText:
      "And this is why the smoothness constant gives us a [inaudible] step size before the descent guarantee breaks.",
    correctedText:
      "And this is why the smoothness constant gives us a maximum stable step size before the descent guarantee breaks.",
    focusedText:
      "And this is why the smoothness constant gives us a maximum stable step size before the descent guarantee breaks.",
    confidence: 0.67,
    speakerConfidence: 0.97,
    overlapped: true,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: {
      id: "reconstruction-1",
      segmentId: "segment-6",
      kind: "SEMANTIC_RECONSTRUCTION",
      startMs: 2_590_000,
      endMs: 2_603_000,
      bestInterpretation:
        "The smoothness bound limits how large the learning rate can be while still guaranteeing descent.",
      interpretationLevel: "meaning",
      alternatives: [
        "The inverse smoothness constant is the largest safe constant step size.",
        "Past the smoothness-derived threshold, the objective is no longer guaranteed to decrease.",
      ],
      confidence: 0.78,
      evidence: [
        timestampEvidence("ev-6", "Obscured professor speech · 43:10", 2_590_000, 2_603_000),
        {
          id: "ev-slide-14",
          sourceType: "slide",
          sourceId: "slides-lecture-8",
          label: "Slide 14 · Descent lemma",
          slide: 14,
          quote: "For η ≤ 1/L, f(xₖ₊₁) ≤ f(xₖ) − η/2 ||∇f(xₖ)||²",
        },
      ],
    },
    evidence: [timestampEvidence("ev-6", "Lecture 8 · 42:59", 2_579_000, 2_617_000)],
  },
  {
    id: "segment-7",
    lectureId,
    speakerId: "speaker-prof",
    speakerLabel: "Professor Chen",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 4_772_000,
    endMs: 4_822_000,
    evidenceText:
      "If you remember one thing: the learning rate is not just a speed dial. It determines whether the procedure is stable at all.",
    correctedText:
      "If you remember one thing: the learning rate is not just a speed dial. It determines whether the procedure is stable at all.",
    focusedText:
      "If you remember one thing: the learning rate is not just a speed dial. It determines whether the procedure is stable at all.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [timestampEvidence("ev-7", "Key takeaway · 79:32", 4_772_000, 4_822_000)],
  },
];

export const demoClips: AudioClipManifest[] = [
  {
    id: "clip-gradient-direction",
    lectureId,
    title: "Why the negative gradient points downhill",
    startMs: 425_000,
    endMs: 486_000,
    speakerId: "speaker-prof",
    transcript: demoTranscript[1]?.focusedText ?? "",
    localObjectKey: null,
    cloudUrl: null,
    checksum: "sha256:demo-gradient-direction",
    conceptIds: ["concept-gradient", "concept-negative-gradient"],
    evidence: [timestampEvidence("ev-clip-1", "Lecture 8 · 7:05–8:06", 425_000, 486_000)],
  },
  {
    id: "clip-learning-rate",
    lectureId,
    title: "The learning rate is not just a speed dial",
    startMs: 4_758_000,
    endMs: 4_834_000,
    speakerId: "speaker-prof",
    transcript: demoTranscript[6]?.focusedText ?? "",
    localObjectKey: null,
    cloudUrl: null,
    checksum: "sha256:demo-learning-rate",
    conceptIds: ["concept-learning-rate", "concept-stability"],
    evidence: [timestampEvidence("ev-clip-2", "Lecture 8 · 79:18–80:34", 4_758_000, 4_834_000)],
  },
];

export const demoConcepts: Concept[] = [
  {
    id: "concept-objective",
    courseId,
    label: "Objective function",
    kind: "concept",
    description: "The quantity the optimization procedure attempts to minimize.",
    mastery: 0.89,
    evidence: [timestampEvidence("ev-c1", "Lecture 6 · objective functions", 318_000, 390_000)],
  },
  {
    id: "concept-gradient",
    courseId,
    label: "Gradient",
    kind: "definition",
    description: "The vector of partial derivatives and local direction of steepest increase.",
    mastery: 0.82,
    evidence: [timestampEvidence("ev-c2", "Lecture 8 · 7:12", 432_000, 474_000)],
  },
  {
    id: "concept-negative-gradient",
    courseId,
    label: "Descent direction",
    kind: "concept",
    description: "A direction whose local movement decreases the objective.",
    mastery: 0.76,
    evidence: [timestampEvidence("ev-c3", "Lecture 8 · 7:12", 432_000, 474_000)],
  },
  {
    id: "concept-learning-rate",
    courseId,
    label: "Learning rate η",
    kind: "formula",
    description: "The step-size parameter controlling each gradient update.",
    mastery: 0.58,
    evidence: [timestampEvidence("ev-c4", "Lecture 8 · 18:56", 1_136_000, 1_196_000)],
  },
  {
    id: "concept-smoothness",
    courseId,
    label: "L-smoothness",
    kind: "definition",
    description: "A bound on how quickly the gradient can change.",
    mastery: 0.44,
    evidence: [timestampEvidence("ev-c5", "Lecture 8 · 42:59", 2_579_000, 2_617_000)],
  },
  {
    id: "concept-stability",
    courseId,
    label: "Optimization stability",
    kind: "concept",
    description: "Whether repeated updates remain controlled and continue to reduce error.",
    mastery: 0.52,
    evidence: [timestampEvidence("ev-c6", "Lecture 8 · 79:32", 4_772_000, 4_822_000)],
  },
  {
    id: "concept-overshoot",
    courseId,
    label: "Overshooting",
    kind: "misconception",
    description: "Large updates can cross the valley and increase error rather than accelerate convergence.",
    mastery: 0.67,
    evidence: [timestampEvidence("ev-c7", "Lecture 8 · 18:56", 1_136_000, 1_196_000)],
  },
];

export const demoConceptEdges: ConceptEdge[] = [
  {
    id: "edge-1",
    sourceConceptId: "concept-objective",
    targetConceptId: "concept-gradient",
    kind: "PREREQUISITE_OF",
    confidence: 0.98,
    evidence: [],
  },
  {
    id: "edge-2",
    sourceConceptId: "concept-gradient",
    targetConceptId: "concept-negative-gradient",
    kind: "DERIVED_FROM",
    confidence: 0.99,
    evidence: [],
  },
  {
    id: "edge-3",
    sourceConceptId: "concept-learning-rate",
    targetConceptId: "concept-overshoot",
    kind: "CAUSES",
    confidence: 0.93,
    evidence: [],
  },
  {
    id: "edge-4",
    sourceConceptId: "concept-smoothness",
    targetConceptId: "concept-learning-rate",
    kind: "APPLIES_TO",
    confidence: 0.91,
    evidence: [],
  },
  {
    id: "edge-5",
    sourceConceptId: "concept-learning-rate",
    targetConceptId: "concept-stability",
    kind: "CAUSES",
    confidence: 0.96,
    evidence: [],
  },
];

export const demoNotes: NoteDocument = {
  id: "note-gradient-descent",
  lectureId,
  title: "Gradient Descent: Direction, Step Size & Stability",
  theme: "academic",
  learningObjectives: [
    "Explain why the negative gradient is a descent direction.",
    "Predict what happens when the learning rate is too large.",
    "Connect L-smoothness to a safe step-size range.",
  ],
  overview:
    "Gradient descent is best understood as a local geometric process. Direction and step size solve different problems: the gradient determines where to move, while the learning rate determines whether those moves are useful and stable.",
  blocks: [
    {
      id: "block-heading-1",
      type: "heading",
      level: 2,
      text: "1. The geometry of the update",
      citations: [],
    },
    {
      id: "block-definition",
      type: "definition",
      term: "Gradient",
      definition:
        "The gradient ∇f(x) points in the local direction of steepest increase. Therefore, −∇f(x) is the natural local direction for decreasing f.",
      citations: [timestampEvidence("note-ev-1", "Professor explanation · 7:12", 432_000, 474_000)],
    },
    {
      id: "block-equation",
      type: "equation",
      latex: "x_{k+1} = x_k - \\eta \\nabla f(x_k)",
      explanation:
        "The negative gradient chooses the direction. The learning rate η scales the distance travelled during each update.",
      citations: [timestampEvidence("note-ev-2", "Lecture 8 · update rule", 512_000, 548_000)],
    },
    {
      id: "block-example",
      type: "example",
      title: "The valley analogy",
      body:
        "Imagine stepping downhill in fog. The gradient tells you which way slopes upward, so you turn around. The learning rate determines how far you step.",
      steps: [
        "Small steps are slow but usually stable.",
        "Moderate steps descend efficiently.",
        "Oversized steps can cross the valley repeatedly.",
      ],
      citations: [timestampEvidence("note-ev-3", "Professor response · 18:56", 1_136_000, 1_196_000)],
    },
    {
      id: "block-reconstruction",
      type: "reconstruction",
      body:
        "Likely meaning: L-smoothness gives a limit on the constant learning rate for which the descent guarantee remains valid. The exact obscured wording was not recoverable.",
      confidence: 0.78,
      citations: [
        timestampEvidence("note-ev-4", "Obscured interval · 43:10", 2_590_000, 2_603_000),
        {
          id: "note-slide-14",
          sourceType: "slide",
          sourceId: "slides-lecture-8",
          label: "Slide 14 · Descent lemma",
          slide: 14,
        },
      ],
    },
    {
      id: "block-warning",
      type: "warning",
      title: "Common misconception",
      body:
        "A larger learning rate is not automatically faster. Beyond a problem-dependent threshold, it can eliminate the guarantee that the objective decreases.",
      citations: [timestampEvidence("note-ev-5", "Student question and response · 18:44", 1_124_000, 1_196_000)],
    },
    {
      id: "block-diagram",
      type: "diagram",
      title: "How step size changes behavior",
      mermaid:
        "flowchart LR\n  Small[Small η] --> Slow[Stable but slow]\n  Medium[Moderate η] --> Fast[Fast convergence]\n  Large[Large η] --> Over[Overshoot]\n  Over --> Diverge[Possible divergence]",
      alt: "Small learning rates converge slowly, moderate rates converge efficiently, and large rates may overshoot or diverge.",
      citations: [timestampEvidence("note-ev-6", "Lecture 8 · step-size comparison", 1_310_000, 1_486_000)],
    },
    {
      id: "block-exam",
      type: "examCue",
      body:
        "The professor explicitly said to remember that the learning rate determines stability, not only speed.",
      explicit: true,
      citations: [timestampEvidence("note-ev-7", "Explicit cue · 79:32", 4_772_000, 4_822_000)],
    },
    {
      id: "block-clip",
      type: "audioClip",
      clipId: "clip-learning-rate",
      caption: "The learning rate is not just a speed dial",
      citations: [timestampEvidence("note-ev-8", "Audio clip · 79:18", 4_758_000, 4_834_000)],
    },
  ],
  glossary: [
    {
      term: "Descent direction",
      definition: "A direction that locally decreases the objective.",
      conceptId: "concept-negative-gradient",
    },
    {
      term: "L-smoothness",
      definition: "A Lipschitz bound on changes in the gradient.",
      conceptId: "concept-smoothness",
    },
  ],
  exercises: [
    {
      id: "exercise-1",
      conceptIds: ["concept-learning-rate", "concept-overshoot"],
      kind: "error_diagnosis",
      difficulty: 3,
      prompt:
        "Training loss oscillates and grows after each update. Give the most likely optimization cause and one corrective action.",
      hints: ["Think about the valley analogy.", "Which part of the update controls distance?"],
      answer:
        "The learning rate is probably too large, causing repeated overshooting. Reduce η or use an adaptive schedule.",
      validation: { method: "model_crosscheck", status: "passed" },
      evidence: [timestampEvidence("exercise-ev-1", "Professor response · 18:56", 1_136_000, 1_196_000)],
    },
    {
      id: "exercise-2",
      conceptIds: ["concept-gradient", "concept-negative-gradient"],
      kind: "explanation",
      difficulty: 2,
      prompt: "Why does gradient descent subtract the gradient rather than add it?",
      hints: ["What direction does the gradient point?"],
      answer:
        "The gradient points toward steepest local increase. Subtracting it moves in the opposite direction, which locally decreases the objective.",
      validation: { method: "human", status: "passed" },
      evidence: [timestampEvidence("exercise-ev-2", "Lecture 8 · 7:12", 432_000, 474_000)],
    },
  ],
  summary: [
    "Direction and step size play separate roles.",
    "The negative gradient gives a local descent direction.",
    "A learning rate can be too large to preserve stability.",
    "Smoothness links the geometry of the objective to a safe step-size range.",
  ],
  prerequisites: ["Partial derivatives", "Vectors", "Objective functions"],
  followUpTopics: ["Momentum", "Adaptive optimizers", "Stochastic gradients"],
  version: 1,
};

export const demoMastery: MasteryState[] = demoConcepts.map((concept, index) => ({
  conceptId: concept.id,
  label: concept.label,
  mastery: concept.mastery ?? 0,
  confidence: 0.65 + (index % 3) * 0.08,
  lastReviewedAt: index < 3 ? "2026-06-18T20:00:00.000Z" : null,
  dueAt: new Date(Date.UTC(2026, 5, 19 + index)).toISOString(),
  prerequisiteGapIds:
    concept.id === "concept-smoothness" ? ["concept-gradient"] : [],
  commonErrors:
    concept.id === "concept-learning-rate"
      ? ["Treats η as only a speed control"]
      : [],
}));

export const demoWorkspace = {
  workspace: {
    id: "workspace-demo",
    name: "Personal Study Notebook",
  },
  course: {
    id: courseId,
    title: "Machine Learning Foundations",
    code: "CS 341",
    term: "Summer 2026",
  },
  lecture: demoLecture,
  transcript: demoTranscript,
  notes: demoNotes,
  clips: demoClips,
  concepts: demoConcepts,
  conceptEdges: demoConceptEdges,
  mastery: demoMastery,
};

export type DemoWorkspace = typeof demoWorkspace;
