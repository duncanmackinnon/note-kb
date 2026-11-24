import type {
  AudioClipManifest,
  Concept,
  ConceptEdge,
  Course,
  EvidenceReference,
  Flashcard,
  InkPage,
  LectureSummary,
  MasteryState,
  NoteDocument,
  StudyEventRecord,
  TranscriptRevision,
  TranscriptSegment,
} from "@note-kb/contracts";

export type StoredSourceAsset = {
  id: string;
  lectureId: string;
  kind: "audio" | "video" | "transcript" | "document";
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  localFilePath: string | null;
  publicUrl: string | null;
  textContent?: string | null;
  createdAt: string;
};

export type StoredLectureRecord = LectureSummary & {
  workspaceId: string;
  sourceAssets: StoredSourceAsset[];
  rawTranscriptInput?: string;
  processingStage: string | null;
  processingError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceStoreData = {
  workspace: {
    id: string;
    name: string;
  };
  courses: Course[];
  lectures: StoredLectureRecord[];
  transcripts: Record<string, TranscriptSegment[]>;
  notes: Record<string, NoteDocument>;
  clips: Record<string, AudioClipManifest[]>;
  inkPages: Record<string, InkPage[]>;
  concepts: Record<string, Concept[]>;
  conceptEdges: Record<string, ConceptEdge[]>;
  flashcards: Record<string, Flashcard[]>;
  mastery: Record<string, MasteryState>;
  studyEvents: StudyEventRecord[];
};

const DEFAULT_WORKSPACE_ID = "ws-local-notebook";

function ev(
  lectureId: string,
  id: string,
  label: string,
  startMs: number,
  endMs: number,
  quote?: string,
): EvidenceReference {
  return {
    id,
    sourceType: "transcript",
    sourceId: lectureId,
    label,
    startMs,
    endMs,
    ...(quote ? { quote } : {}),
  };
}

function rev(
  lectureId: string,
  id: string,
  segmentId: string,
  originalText: string,
  revisedText: string,
  reason: TranscriptRevision["reason"],
  confidence: number,
  startMs: number,
  endMs: number,
): TranscriptRevision {
  return {
    id,
    segmentId,
    originalText,
    revisedText,
    reason,
    confidence,
    evidence: [ev(lectureId, `${id}-ev`, "Context-verified transcript revision", startMs, endMs)],
  };
}

export function createEmptyWorkspaceData(
  workspaceId: string,
  name = "Personal Study Notebook",
): WorkspaceStoreData {
  return {
    workspace: {
      id: workspaceId,
      name,
    },
    courses: [],
    lectures: [],
    transcripts: {},
    notes: {},
    clips: {},
    inkPages: {},
    concepts: {},
    conceptEdges: {},
    flashcards: {},
    mastery: {},
    studyEvents: [],
  };
}

function scopeId(workspaceId: string, baseId: string): string {
  if (workspaceId === DEFAULT_WORKSPACE_ID) return baseId;
  const suffix = workspaceId.replace(/[^a-zA-Z0-9]/g, "").slice(-10) || "ws";
  return `${baseId}-${suffix}`;
}

export function buildSampleCourseBundle(workspaceId: string): {
  course: Course;
  lectures: StoredLectureRecord[];
  transcripts: Record<string, TranscriptSegment[]>;
  notes: Record<string, NoteDocument>;
  clips: Record<string, AudioClipManifest[]>;
  inkPages: Record<string, InkPage[]>;
  concepts: Concept[];
  conceptEdges: ConceptEdge[];
  flashcards: Flashcard[];
  mastery: Record<string, MasteryState>;
} {
  const courseId = scopeId(workspaceId, "course-ml230");
  const lectureId = scopeId(workspaceId, "lecture-ml230-prompt-systems");
  const sid = (base: string) => scopeId(workspaceId, base);
  const nowIso = new Date().toISOString();
  const dueYesterday = "2026-10-28T12:00:00.000Z";
  const dueTomorrow = "2026-10-30T12:00:00.000Z";

  const cBoundary = sid("c-ml230-boundary");
  const cDrift = sid("c-ml230-drift");
  const cSpec = sid("c-ml230-spec");
  const cFewshot = sid("c-ml230-fewshot");
  const cReflection = sid("c-ml230-reflection");
  const cChaining = sid("c-ml230-chaining");
  const cEval = sid("c-ml230-eval");

  const transcript: TranscriptSegment[] = [
    {
      id: sid("ml230-seg-0"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 0,
      endMs: 13_072,
      evidenceText:
        "Welcome back to Applied Machine Learning Systems. Today we are moving into prompt systems engineering, and I want to open with a controlled lab study that explains why informal prompting breaks down in production.",
      correctedText:
        "Welcome back to Applied Machine Learning Systems. Today we are moving into prompt systems engineering, and I want to open with a controlled lab study that explains why informal prompting breaks down in production.",
      focusedText:
        "Introduction to prompt systems engineering via a controlled lab study showing why informal prompting breaks down in production.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-0"), "Opening · 0:00", 0, 13_072)],
    },
    {
      id: sid("ml230-seg-1"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 13_472,
      endMs: 31_668,
      evidenceText:
        "In a recent internal benchmark, researchers divided sixty product analysts into three cohorts working on multi-step triage tasks. The first group worked without model assistance, the second used a baseline L M, and the third used the same model paired with spec driven prompt training.",
      correctedText:
        "In a recent internal benchmark, researchers divided sixty product analysts into three cohorts working on multi-step triage tasks. The first group worked without model assistance, the second used a baseline LLM, and the third used the same model paired with spec-driven prompt training.",
      focusedText:
        "A three-cohort analyst study compared unassisted triage, baseline LLM access, and LLM access paired with spec-driven prompt training.",
      confidence: 0.97,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [
        rev(lectureId, sid("ml230-rev-1a"), sid("ml230-seg-1"), "L M", "LLM", "terminology", 0.96, 13_472, 31_668),
        rev(lectureId, sid("ml230-rev-1b"), sid("ml230-seg-1"), "spec driven", "spec-driven", "terminology", 0.94, 13_472, 31_668),
      ],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-1"), "Cohort benchmark · 0:13", 13_472, 31_668)],
    },
    {
      id: sid("ml230-seg-2"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 32_068,
      endMs: 52_209,
      evidenceText:
        "The boundary between success and failure turned out to be highly uneven. Inside the model capability boundary, analysts gained speed and higher rubric scores. Outside that boundary, however, analysts suffered from automation drift, accepting fluent mistakes without checking the underlying evidence.",
      correctedText:
        "The boundary between success and failure turned out to be highly uneven. Inside the model capability boundary, analysts gained speed and higher rubric scores. Outside that boundary, however, analysts suffered from automation drift, accepting fluent mistakes without checking the underlying evidence.",
      focusedText:
        "Inside the uneven capability boundary, models improve speed and rubric quality; outside it, automation drift degrades accuracy when reviewers skip verification.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-2"), "Capability boundary & automation drift · 0:32", 32_068, 52_209)],
    },
    {
      id: sid("ml230-seg-3"),
      lectureId,
      speakerId: "speaker-ml230-student-logistics",
      speakerLabel: "Student",
      speakerRole: "student",
      turnKind: "administrative_exchange",
      startMs: 52_609,
      endMs: 58_503,
      evidenceText: "Quick check, are the lab four rubric notes posted on the course portal tonight or tomorrow?",
      correctedText: "Quick check: are the lab four rubric notes posted on the course portal tonight or tomorrow?",
      focusedText: null,
      confidence: 0.93,
      speakerConfidence: 0.9,
      overlapped: false,
      collapsedInFocusedView: true,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-3"), "Logistics check · 0:52", 52_609, 58_503)],
    },
    {
      id: sid("ml230-seg-4"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 64_000,
      endMs: 118_000,
      evidenceText:
        "Let us examine why bare requests fail. If you only write 'Summarize this incident report' alongside an attachment, the model has no guidance on target audience, word budget, required schema, or escalation rules.",
      correctedText:
        "Let us examine why bare requests fail. If you only write 'Summarize this incident report' alongside an attachment, the model has no guidance on target audience, word budget, required schema, or escalation rules.",
      focusedText:
        "Underspecified prompts ('Summarize this incident report') fail because audience, length bounds, output schema, and prioritization rules are left implicit.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-4"), "Context specification · 1:04", 64_000, 118_000)],
    },
    {
      id: sid("ml230-seg-5"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 142_000,
      endMs: 176_000,
      evidenceText:
        "A second pattern is separated reflection. Instead of demanding perfection in a single pass, generate a candidate response, pass it to a critic step scored against explicit constraints, and revise only where criteria fail.",
      correctedText:
        "A second pattern is separated reflection. Instead of demanding perfection in a single pass, generate a candidate response, pass it to a critic step scored against explicit constraints, and revise only where criteria fail.",
      focusedText:
        "Reflection loops decouple generation from rubric-based critique and targeted revision.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-5"), "Reflection loop · 2:22", 142_000, 176_000)],
    },
    {
      id: sid("ml230-seg-6"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 198_000,
      endMs: 248_000,
      evidenceText:
        "Next, explicit step-by-step decomposition allocates intermediate tokens for verification before the final answer is emitted, preventing skipped constraints on multi-clause rules.",
      correctedText:
        "Next, explicit step-by-step decomposition allocates intermediate tokens for verification before the final answer is emitted, preventing skipped constraints on multi-clause rules.",
      focusedText:
        "Explicit step-by-step decomposition allocates intermediate verification steps so multi-clause constraints are not skipped.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-6"), "Step-by-step decomposition · 3:18", 198_000, 248_000)],
    },
    {
      id: sid("ml230-seg-7"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 412_000,
      endMs: 486_000,
      evidenceText:
        "For production reliability, teams curate living few-shot libraries. Whenever a real ticket reveals an ambiguous edge case, a domain reviewer labels the expected output and adds it to the prompt's demonstration set.",
      correctedText:
        "For production reliability, teams curate living few-shot libraries. Whenever a real ticket reveals an ambiguous edge case, a domain reviewer labels the expected output and adds it to the prompt's demonstration set.",
      focusedText:
        "Curated few-shot demonstrations act as a lightweight labeled dataset for production edge cases without retraining model weights.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-7"), "Few-shot curation · 6:52", 412_000, 486_000)],
    },
    {
      id: sid("ml230-seg-8"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 720_000,
      endMs: 792_000,
      evidenceText:
        "If you cram extraction, classification, and response drafting into one giant prompt, debugging becomes guesswork because everything is coupled. Prompt chaining separates each stage behind typed JSON contracts so you can inspect and test every stage independently.",
      correctedText:
        "If you cram extraction, classification, and response drafting into one giant prompt, debugging becomes guesswork because everything is coupled. Prompt chaining separates each stage behind typed JSON contracts so you can inspect and test every stage independently.",
      focusedText:
        "Prompt chaining splits multi-stage pipelines behind typed intermediate outputs so failures can be localized and debugged independently.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-8"), "Prompt chaining · 12:00", 720_000, 792_000)],
    },
    {
      id: sid("ml230-seg-9"),
      lectureId,
      speakerId: "speaker-ml230-prof",
      speakerLabel: "Dr. Maya Lin",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 1_140_000,
      endMs: 1_215_000,
      evidenceText:
        "Finally, never deploy prompt edits by intuition alone. Pair versioned prompts with an automated eval sweet of golden test cases and deterministic schema checks before shipping.",
      correctedText:
        "Finally, never deploy prompt edits by intuition alone. Pair versioned prompts with an automated evaluation suite of golden test cases and deterministic schema checks before shipping.",
      focusedText:
        "Automated regression evaluation pairs golden datasets, rubric checks, and schema assertions before deploying prompt revisions.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [
        rev(lectureId, sid("ml230-rev-9"), sid("ml230-seg-9"), "eval sweet", "evaluation suite", "terminology", 0.95, 1_140_000, 1_215_000),
      ],
      reconstruction: null,
      evidence: [ev(lectureId, sid("ml230-ev-9"), "Automated evaluation · 19:00", 1_140_000, 1_215_000)],
    },
  ];

  const clipIntroId = sid("ml230-clip-intro");
  const clipCohortId = sid("ml230-clip-cohort");
  const clipDriftId = sid("ml230-clip-drift");

  const clips: AudioClipManifest[] = [
    {
      id: clipIntroId,
      lectureId,
      title: "Motivating prompt systems engineering",
      startMs: 0,
      endMs: 13_072,
      speakerId: "speaker-ml230-prof",
      transcript: transcript[0]!.correctedText,
      localObjectKey: null,
      cloudUrl: "/demo/sample/capability-boundary-intro.opus",
      checksum: "sha256:b3a805be809493879ff8c00e08a9be173b6f91ddaf3a3ce06f52d41d7ac595be",
      conceptIds: [cSpec],
      evidence: [ev(lectureId, sid("ml230-clip-ev-1"), "Opening · 0:00", 0, 13_072)],
    },
    {
      id: clipCohortId,
      lectureId,
      title: "Three-cohort analyst benchmark",
      startMs: 13_472,
      endMs: 31_668,
      speakerId: "speaker-ml230-prof",
      transcript: transcript[1]!.correctedText,
      localObjectKey: null,
      cloudUrl: "/demo/sample/cohort-experiment.opus",
      checksum: "sha256:a2ba59725ff43ccdff199a7224f71bd844436b1dae7629a5764193c57190da54",
      conceptIds: [cBoundary],
      evidence: [ev(lectureId, sid("ml230-clip-ev-2"), "Cohort benchmark · 0:13", 13_472, 31_668)],
    },
    {
      id: clipDriftId,
      lectureId,
      title: "Automation drift outside the capability boundary",
      startMs: 32_068,
      endMs: 52_209,
      speakerId: "speaker-ml230-prof",
      transcript: transcript[2]!.correctedText,
      localObjectKey: null,
      cloudUrl: "/demo/sample/oversight-failure.opus",
      checksum: "sha256:84db5477445528987ffc066d4e2984cec1b6924fc03408e3663646b76e0ff951",
      conceptIds: [cBoundary, cDrift],
      evidence: [ev(lectureId, sid("ml230-clip-ev-3"), "Capability boundary · 0:32", 32_068, 52_209)],
    },
  ];

  const noteDoc: NoteDocument = {
    id: sid("notes-ml230-prompt-systems"),
    lectureId,
    title: "Prompt Systems, Modular Chaining & Capability Boundaries",
    theme: "academic",
    learningObjectives: [
      "Distinguish tasks inside vs. outside an LLM's uneven capability boundary.",
      "Transform underspecified prompts into constrained specifications with role, schema, and few-shot examples.",
      "Decompose monolithic prompts into debuggable chains and automated regression evaluation suites.",
    ],
    overview:
      "Controlled benchmarks show LLM assistance is uneven across seemingly similar workflows. Reliable engineering pairs explicit context specification, structured reasoning patterns (decomposition, reflection, few-shot curation), typed prompt chains, and automated evaluation harnesses.",
    blocks: [
      {
        id: sid("ml230-b1"),
        type: "heading",
        level: 2,
        text: "1. Capability Boundaries & Human Oversight",
        citations: [],
      },
      {
        id: sid("ml230-b2"),
        type: "definition",
        term: "Uneven capability boundary",
        definition:
          "An irregular boundary in task space: inside the boundary, LLMs substantially raise throughput and rubric quality; outside the boundary, fluent hallucinations degrade outcomes whenever reviewers stop verifying source evidence.",
        citations: [
          ev(lectureId, sid("ml230-nb-1"), "Cohort benchmark · 0:13", 13_472, 31_668),
          ev(lectureId, sid("ml230-nb-2"), "Capability boundary · 0:32", 32_068, 52_209),
        ],
      },
      {
        id: sid("ml230-b3"),
        type: "audioClip",
        clipId: clipDriftId,
        caption: "Dr. Maya Lin on automation drift outside the capability boundary",
        citations: [ev(lectureId, sid("ml230-nb-3"), "Audio · 0:32 to 0:52", 32_068, 52_209)],
      },
      {
        id: sid("ml230-b4"),
        type: "transcriptExcerpt",
        speaker: "Dr. Maya Lin",
        startMs: 32_068,
        text: "Inside the model capability boundary, analysts gained speed and higher rubric scores. Outside that boundary, however, analysts suffered from automation drift, accepting fluent mistakes without checking the underlying evidence.",
        citations: [ev(lectureId, sid("ml230-nb-4"), "Verbatim excerpt · 0:32", 32_068, 52_209)],
      },
      {
        id: sid("ml230-b5"),
        type: "heading",
        level: 2,
        text: "2. Prompt Specification, Reflection & Few-Shot Curation",
        citations: [],
      },
      {
        id: sid("ml230-b6"),
        type: "example",
        title: "Repairing an underspecified incident summary prompt",
        body: "Asking 'Summarize this incident report' leaves length, audience, schema, and escalation criteria ambiguous.",
        steps: [
          "Define target audience, domain role, and decision context.",
          "Specify exact JSON or section schema, word budget, and escalation rules.",
          "Attach labeled few-shot edge cases harvested from production triage tickets.",
        ],
        citations: [
          ev(lectureId, sid("ml230-nb-5"), "Context specification · 1:04", 64_000, 118_000),
          ev(lectureId, sid("ml230-nb-6"), "Few-shot curation · 6:52", 412_000, 486_000),
        ],
      },
      {
        id: sid("ml230-b7"),
        type: "heading",
        level: 2,
        text: "3. Modular Chaining & Automated Evaluation",
        citations: [],
      },
      {
        id: sid("ml230-b8"),
        type: "diagram",
        title: "Prompt chaining vs. monolithic prompt debugging",
        mermaid:
          "flowchart LR\n  Input[User Input] --> Step1[Extract Signals]\n  Step1 --> Inspect1[Inspect Intermediate JSON]\n  Inspect1 --> Step2[Draft Response]\n  Step2 --> Critique[Reflection & Rubric Eval]",
        alt: "Input flows through signal extraction, intermediate JSON inspection, response drafting, and rubric evaluation.",
        citations: [ev(lectureId, sid("ml230-nb-7"), "Chaining · 12:00", 720_000, 792_000)],
      },
      {
        id: sid("ml230-b9"),
        type: "warning",
        title: "Do not ship prompt edits on intuition alone",
        body: "Ad-hoc spot checks help early exploration, but production prompts require versioned golden test matrices, schema validation, and automated regression suites before release.",
        citations: [ev(lectureId, sid("ml230-nb-8"), "Evaluation · 19:00", 1_140_000, 1_215_000)],
      },
    ],
    glossary: [
      {
        term: "Uneven capability boundary",
        definition: "Irregular frontier separating tasks where models improve human performance from tasks where they degrade it.",
        conceptId: cBoundary,
      },
      {
        term: "Prompt chaining",
        definition: "Decomposing a complex task into sequential prompts with inspectable, typed intermediate artifacts.",
        conceptId: cChaining,
      },
    ],
    exercises: [
      {
        id: sid("ex-ml230-1"),
        conceptIds: [cChaining, cEval],
        kind: "error_diagnosis",
        difficulty: 3,
        prompt:
          "A team embeds extraction, classification, and response drafting inside a single 1,800-word prompt. Accuracy drops on edge cases, and engineers cannot tell which stage failed. What structural change did the lecture recommend and why?",
        hints: [
          "Consider what happens to intermediate verification when all instructions share one prompt.",
          "How do you isolate which stage is weakest?",
        ],
        answer:
          "Split the monolithic prompt into a typed prompt chain so each stage produces an inspectable intermediate output (extracted signals first, then classification, then drafting) that can be debugged and tested independently.",
        validation: { method: "human", status: "passed" },
        evidence: [ev(lectureId, sid("ex-ml230-ev-1"), "Chaining · 12:00", 720_000, 792_000)],
      },
      {
        id: sid("ex-ml230-2"),
        conceptIds: [cBoundary, cDrift],
        kind: "explanation",
        difficulty: 2,
        prompt:
          "In the three-cohort analyst study, why did baseline LLM access lower accuracy on tasks outside the model capability boundary?",
        hints: ["Recall the concept of automation drift discussed at 0:32."],
        answer:
          "Outside the capability boundary, the model produced fluent but flawed outputs, and analysts experienced automation drift, accepting mistakes without checking the underlying evidence.",
        validation: { method: "human", status: "passed" },
        evidence: [ev(lectureId, sid("ex-ml230-ev-2"), "Capability boundary · 0:32", 32_068, 52_209)],
      },
    ],
    summary: [
      "Model assistance helps inside the capability boundary but hurts outside it when reviewers skip verification.",
      "Strong prompts specify audience, schema, constraints, and living few-shot examples.",
      "Chaining exposes typed intermediate outputs for targeted debugging and automated regression testing.",
    ],
    prerequisites: ["Transformer inference basics", "Zero-shot vs. in-context learning"],
    followUpTopics: ["Retrieval-augmented generation", "Deterministic schema validators"],
    version: 1,
  };

  const concepts: Concept[] = [
    {
      id: cBoundary,
      courseId,
      label: "Capability Boundary",
      kind: "concept",
      description: "Uneven boundary where LLMs excel on some tasks yet fail unpredictably on seemingly similar ones.",
      mastery: 0.82,
      evidence: [ev(lectureId, sid("cev-1"), "Cohort benchmark · 0:13", 13_472, 31_668)],
    },
    {
      id: cDrift,
      courseId,
      label: "Automation Drift",
      kind: "misconception",
      description: "Accepting fluent model outputs outside the capability boundary without verifying source evidence.",
      mastery: 0.74,
      evidence: [ev(lectureId, sid("cev-2"), "Capability boundary · 0:32", 32_068, 52_209)],
    },
    {
      id: cSpec,
      courseId,
      label: "Context Specification",
      kind: "procedure",
      description: "Supplying explicit audience, word budget, output schema, and prioritization rules in a prompt.",
      mastery: 0.88,
      evidence: [ev(lectureId, sid("cev-3"), "Context specification · 1:04", 64_000, 118_000)],
    },
    {
      id: cFewshot,
      courseId,
      label: "Few-Shot Curation",
      kind: "procedure",
      description: "Maintaining labeled production edge cases directly inside prompts as in-context demonstrations.",
      mastery: 0.61,
      evidence: [ev(lectureId, sid("cev-4"), "Few-shot · 6:52", 412_000, 486_000)],
    },
    {
      id: cReflection,
      courseId,
      label: "Reflection Loop",
      kind: "procedure",
      description: "Generating an initial candidate, critiquing it against explicit criteria, and revising.",
      mastery: 0.68,
      evidence: [ev(lectureId, sid("cev-5"), "Reflection · 2:22", 142_000, 176_000)],
    },
    {
      id: cChaining,
      courseId,
      label: "Prompt Chaining",
      kind: "concept",
      description: "Splitting multi-step workflows into sequential prompts with inspectable typed intermediate outputs.",
      mastery: 0.48,
      evidence: [ev(lectureId, sid("cev-6"), "Chaining · 12:00", 720_000, 792_000)],
    },
    {
      id: cEval,
      courseId,
      label: "Automated Prompt Evaluation",
      kind: "procedure",
      description: "Testing prompts systematically against golden datasets, schema assertions, and rubric checks.",
      mastery: 0.42,
      evidence: [ev(lectureId, sid("cev-7"), "Evaluation · 19:00", 1_140_000, 1_215_000)],
    },
  ];

  const conceptEdges: ConceptEdge[] = [
    {
      id: sid("ce-ml230-1"),
      sourceConceptId: cBoundary,
      targetConceptId: cDrift,
      kind: "CAUSES",
      confidence: 0.94,
      evidence: [],
    },
    {
      id: sid("ce-ml230-2"),
      sourceConceptId: cSpec,
      targetConceptId: cFewshot,
      kind: "PREREQUISITE_OF",
      confidence: 0.91,
      evidence: [],
    },
    {
      id: sid("ce-ml230-3"),
      sourceConceptId: cSpec,
      targetConceptId: cChaining,
      kind: "PREREQUISITE_OF",
      confidence: 0.93,
      evidence: [],
    },
    {
      id: sid("ce-ml230-4"),
      sourceConceptId: cReflection,
      targetConceptId: cChaining,
      kind: "PART_OF",
      confidence: 0.88,
      evidence: [],
    },
    {
      id: sid("ce-ml230-5"),
      sourceConceptId: cChaining,
      targetConceptId: cEval,
      kind: "PREREQUISITE_OF",
      confidence: 0.95,
      evidence: [],
    },
  ];

  const flashcards: Flashcard[] = [
    {
      id: sid("fc-ml230-1"),
      courseId,
      lectureId,
      conceptId: cBoundary,
      kind: "atomic",
      front: "What is the uneven capability boundary of large language models?",
      back: "An irregular boundary in task space where models boost speed and quality on tasks inside the boundary while degrading outcomes on seemingly similar tasks outside it.",
      citations: [ev(lectureId, sid("fc-ev-1"), "Capability boundary · 0:32", 32_068, 52_209)],
    },
    {
      id: sid("fc-ml230-2"),
      courseId,
      lectureId,
      conceptId: cChaining,
      kind: "explanation",
      front: "Why does prompt chaining make LLM systems easier to debug than a single long prompt?",
      back: "Chaining exposes typed intermediate outputs between stages, letting engineers localize which step failed and evaluate each stage independently.",
      citations: [ev(lectureId, sid("fc-ev-2"), "Chaining · 12:00", 720_000, 792_000)],
    },
    {
      id: sid("fc-ml230-3"),
      courseId,
      lectureId,
      conceptId: cEval,
      kind: "atomic",
      front: "How do engineering teams prevent regressions when iterating on prompts and few-shot examples?",
      back: "By curating labeled edge-case test sets and running automated evaluation suites with deterministic schema checks and rubrics before deployment.",
      citations: [ev(lectureId, sid("fc-ev-3"), "Evaluation · 19:00", 1_140_000, 1_215_000)],
    },
  ];

  const mastery: Record<string, MasteryState> = {};
  for (const concept of concepts) {
    const score = concept.mastery ?? 0.5;
    const incomingPrereqs = conceptEdges
      .filter((edge) => edge.targetConceptId === concept.id && edge.kind === "PREREQUISITE_OF")
      .map((edge) => edge.sourceConceptId)
      .filter((prereqId) => {
        const prereq = concepts.find((item) => item.id === prereqId);
        return (prereq?.mastery ?? 0.5) < 0.65;
      });
    mastery[concept.id] = {
      conceptId: concept.id,
      label: concept.label,
      mastery: score,
      confidence: score >= 0.75 ? 0.84 : 0.62,
      lastReviewedAt: score >= 0.7 ? "2026-10-26T15:00:00.000Z" : null,
      dueAt: score < 0.7 ? dueYesterday : dueTomorrow,
      prerequisiteGapIds: incomingPrereqs,
      commonErrors:
        concept.id === cDrift
          ? ["Assuming high fluency implies factual accuracy outside the capability boundary"]
          : [],
    };
  }

  const course: Course = {
    id: courseId,
    workspaceId,
    title: "Applied Machine Learning Systems",
    code: "ML 230",
    term: "Sample Lecture",
    description: "Applied machine learning systems, prompt chaining, and automated evaluation.",
  };

  const lectureRecord: StoredLectureRecord = {
    id: lectureId,
    workspaceId,
    courseId,
    title: "Prompt Systems, Modular Chaining & Capability Boundaries",
    occurredAt: "2026-10-22T16:30:00.000Z",
    durationMs: 1_215_000,
    status: "ready",
    processingProgress: 1,
    professorLabel: "Dr. Maya Lin",
    professorConfidence: 0.98,
    topicLabels: ["capability boundary", "context specification", "chaining", "evaluation"],
    audioUrl: "/demo/sample/lecture-opening.opus",
    transcriptSegmentCount: transcript.length,
    sourceAssets: [
      {
        id: sid("asset-ml230-audio"),
        lectureId,
        kind: "audio",
        fileName: "ml230-lecture-opening.opus",
        mimeType: "audio/ogg; codecs=opus",
        byteSize: 323_224,
        sha256: "55bbab6780956d167c0d491a459650b9d6cd040800892c826c2762622d1494af",
        localFilePath: null,
        publicUrl: "/demo/sample/lecture-opening.opus",
        createdAt: nowIso,
      },
    ],
    processingStage: "completed",
    processingError: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    course,
    lectures: [lectureRecord],
    transcripts: { [lectureId]: transcript },
    notes: { [lectureId]: noteDoc },
    clips: { [lectureId]: clips },
    inkPages: {
      [lectureId]: [
        {
          id: sid("ink-page-ml230-1"),
          workspaceId,
          lectureId,
          pageNumber: 1,
          paperTemplate: "cornell",
          strokes: [],
          updatedAt: nowIso,
        },
      ],
    },
    concepts,
    conceptEdges,
    flashcards,
    mastery,
  };
}

export function createInitialSeedData(): WorkspaceStoreData {
  const sample = buildSampleCourseBundle(DEFAULT_WORKSPACE_ID);
  const optCourseId = "course-cs341";
  const optLectureId = "lecture-gradient-descent";
  const nowIso = "2026-10-29T12:00:00.000Z";
  const dueYesterday = "2026-10-28T12:00:00.000Z";
  const dueTomorrow = "2026-10-30T12:00:00.000Z";

  const optTranscript: TranscriptSegment[] = [
    {
      id: "opt-seg-1",
      lectureId: optLectureId,
      speakerId: "speaker-prof-chen",
      speakerLabel: "Professor Chen",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 52_000,
      endMs: 78_000,
      evidenceText:
        "Today we're going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
      correctedText:
        "Today, we're going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
      focusedText:
        "Today, we're going to make gradient descent feel less like an algorithm you memorize and more like a physical process you can reason about.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [
        rev(
          optLectureId,
          "opt-rev-1",
          "opt-seg-1",
          "Today we're going to make",
          "Today, we're going to make",
          "punctuation",
          0.99,
          52_000,
          78_000,
        ),
      ],
      reconstruction: null,
      evidence: [ev(optLectureId, "opt-ev-1", "Lecture 8 · 0:52", 52_000, 78_000)],
    },
    {
      id: "opt-seg-2",
      lectureId: optLectureId,
      speakerId: "speaker-prof-chen",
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
      evidence: [ev(optLectureId, "opt-ev-2", "Lecture 8 · 7:12", 432_000, 474_000)],
    },
    {
      id: "opt-seg-3",
      lectureId: optLectureId,
      speakerId: "speaker-opt-student-a",
      speakerLabel: "Student",
      speakerRole: "student",
      turnKind: "relevant_question",
      startMs: 1_124_000,
      endMs: 1_134_000,
      evidenceText: "Why doesn't making the learning rate bigger always make it faster?",
      correctedText: "Why doesn't making the learning rate bigger always make it faster?",
      focusedText: "Why doesn't making the learning rate bigger always make it faster?",
      confidence: 0.95,
      speakerConfidence: 0.92,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(optLectureId, "opt-ev-3", "Student question · 18:44", 1_124_000, 1_134_000)],
    },
    {
      id: "opt-seg-4",
      lectureId: optLectureId,
      speakerId: "speaker-prof-chen",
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
        rev(
          optLectureId,
          "opt-rev-4",
          "opt-seg-4",
          "If the rate is too large",
          "If the learning rate is too large,",
          "terminology",
          0.98,
          1_136_000,
          1_196_000,
        ),
      ],
      reconstruction: null,
      evidence: [ev(optLectureId, "opt-ev-4", "Professor response · 18:56", 1_136_000, 1_196_000)],
    },
    {
      id: "opt-seg-5",
      lectureId: optLectureId,
      speakerId: "speaker-opt-side",
      speakerLabel: "Side conversation",
      speakerRole: "student",
      turnKind: "side_conversation",
      startMs: 2_581_000,
      endMs: 2_595_000,
      evidenceText: "Did you finish the assignment? I couldn't get question four.",
      correctedText: "Did you finish the assignment? I couldn't get question four.",
      focusedText: null,
      confidence: 0.9,
      speakerConfidence: 0.87,
      overlapped: true,
      collapsedInFocusedView: true,
      revisions: [],
      reconstruction: null,
      evidence: [ev(optLectureId, "opt-ev-5", "Side conversation · 43:01", 2_581_000, 2_595_000)],
    },
    {
      id: "opt-seg-6",
      lectureId: optLectureId,
      speakerId: "speaker-prof-chen",
      speakerLabel: "Professor Chen",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 2_579_000,
      endMs: 2_617_000,
      evidenceText:
        "And this is why the smoothness constant gives us a [inaudible] step size before the descent guarantee breaks.",
      correctedText:
        "And this is why the smoothness constant gives us a [obscured] step size bound before the descent guarantee breaks.",
      focusedText:
        "And this is why the smoothness constant gives us a step-size upper bound before the descent guarantee breaks.",
      confidence: 0.64,
      speakerConfidence: 0.97,
      overlapped: true,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: {
        id: "opt-recon-1",
        segmentId: "opt-seg-6",
        kind: "SEMANTIC_RECONSTRUCTION",
        startMs: 2_590_000,
        endMs: 2_603_000,
        bestInterpretation:
          "The L-smoothness constant bounds how large the constant learning rate η can be (η ≤ 2/L, with η = 1/L optimal from the quadratic upper bound) while still guaranteeing monotonic descent.",
        interpretationLevel: "meaning",
        alternatives: [
          "The inverse smoothness constant 1/L is the safe constant step size.",
          "Past the 2/L smoothness threshold, the objective is no longer guaranteed to decrease.",
        ],
        confidence: 0.78,
        evidence: [
          ev(optLectureId, "opt-ev-6a", "Obscured professor speech · 43:10", 2_590_000, 2_603_000),
          {
            id: "opt-ev-slide-14",
            sourceType: "slide",
            sourceId: "slides-lecture-8",
            label: "Slide 14 · Descent lemma",
            slide: 14,
            quote: "For η ≤ 1/L, f(x_{k+1}) ≤ f(x_k) - (η/2)||∇f(x_k)||_2^2",
          },
        ],
      },
      evidence: [ev(optLectureId, "opt-ev-6", "Lecture 8 · 42:59", 2_579_000, 2_617_000)],
    },
    {
      id: "opt-seg-7",
      lectureId: optLectureId,
      speakerId: "speaker-prof-chen",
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
      evidence: [ev(optLectureId, "opt-ev-7", "Key takeaway · 1:19:32", 4_772_000, 4_822_000)],
    },
  ];

  const optConcepts: Concept[] = [
    {
      id: "concept-objective",
      courseId: optCourseId,
      label: "Objective Function",
      kind: "concept",
      description: "Scalar loss function f(x) minimized by the optimization algorithm.",
      mastery: 0.89,
      evidence: [ev(optLectureId, "ocev-1", "Lecture 8 · 0:52", 52_000, 78_000)],
    },
    {
      id: "concept-gradient",
      courseId: optCourseId,
      label: "Gradient ∇f(x)",
      kind: "definition",
      description: "Vector of partial derivatives pointing in the direction of steepest local increase.",
      mastery: 0.82,
      evidence: [ev(optLectureId, "ocev-2", "Lecture 8 · 7:12", 432_000, 474_000)],
    },
    {
      id: "concept-negative-gradient",
      courseId: optCourseId,
      label: "Steepest Descent Direction",
      kind: "concept",
      description: "Moving along -∇f(x) decreases f(x) to first order.",
      mastery: 0.76,
      evidence: [ev(optLectureId, "ocev-3", "Lecture 8 · 7:12", 432_000, 474_000)],
    },
    {
      id: "concept-learning-rate",
      courseId: optCourseId,
      label: "Learning Rate η",
      kind: "formula",
      description: "Step-size scalar governing distance traveled along -∇f(x) per iteration.",
      mastery: 0.58,
      evidence: [ev(optLectureId, "ocev-4", "Lecture 8 · 18:56", 1_136_000, 1_196_000)],
    },
    {
      id: "concept-smoothness",
      courseId: optCourseId,
      label: "L-Smoothness",
      kind: "theorem",
      description: "Lipschitz continuity of ∇f: ||∇f(x) - ∇f(y)|| ≤ L||x - y||, yielding a quadratic upper bound.",
      mastery: 0.44,
      evidence: [ev(optLectureId, "ocev-5", "Lecture 8 · 42:59", 2_579_000, 2_617_000)],
    },
    {
      id: "concept-stability",
      courseId: optCourseId,
      label: "Optimization Stability",
      kind: "concept",
      description: "Condition under which iterates contract error rather than oscillating or diverging.",
      mastery: 0.52,
      evidence: [ev(optLectureId, "ocev-6", "Lecture 8 · 1:19:32", 4_772_000, 4_822_000)],
    },
  ];

  const optEdges: ConceptEdge[] = [
    {
      id: "oedge-1",
      sourceConceptId: "concept-objective",
      targetConceptId: "concept-gradient",
      kind: "PREREQUISITE_OF",
      confidence: 0.98,
      evidence: [],
    },
    {
      id: "oedge-2",
      sourceConceptId: "concept-gradient",
      targetConceptId: "concept-negative-gradient",
      kind: "DERIVED_FROM",
      confidence: 0.99,
      evidence: [],
    },
    {
      id: "oedge-3",
      sourceConceptId: "concept-negative-gradient",
      targetConceptId: "concept-learning-rate",
      kind: "PREREQUISITE_OF",
      confidence: 0.92,
      evidence: [],
    },
    {
      id: "oedge-4",
      sourceConceptId: "concept-smoothness",
      targetConceptId: "concept-learning-rate",
      kind: "APPLIES_TO",
      confidence: 0.94,
      evidence: [],
    },
    {
      id: "oedge-5",
      sourceConceptId: "concept-learning-rate",
      targetConceptId: "concept-stability",
      kind: "CAUSES",
      confidence: 0.96,
      evidence: [],
    },
  ];

  const optNotes: NoteDocument = {
    id: "notes-gradient-descent",
    lectureId: optLectureId,
    title: "Gradient Descent, Smoothness & Step-Size Stability",
    theme: "academic",
    learningObjectives: [
      "Derive why -∇f(x) is the local steepest descent direction.",
      "Explain why oversized learning rates cause valley-crossing oscillation.",
      "Use L-smoothness and the descent lemma to bound stable constant step sizes.",
    ],
    overview:
      "Gradient descent couples local first-order geometry (direction -∇f) with curvature control (step size η). When ∇f is L-Lipschitz, the quadratic upper bound guarantees monotonic descent for 0 < η ≤ 1/L.",
    blocks: [
      {
        id: "opt-b1",
        type: "heading",
        level: 2,
        text: "1. First-Order Update Geometry",
        citations: [],
      },
      {
        id: "opt-b2",
        type: "definition",
        term: "Gradient & Descent Direction",
        definition:
          "The gradient ∇f(x) points in the direction of steepest local increase of f. Negating it gives -∇f(x), the steepest local descent direction.",
        citations: [ev(optLectureId, "onb-1", "Professor Chen · 7:12", 432_000, 474_000)],
      },
      {
        id: "opt-b3",
        type: "equation",
        latex: "x_{k+1} = x_k - \\eta \\nabla f(x_k)",
        explanation:
          "Each iterate moves opposite the gradient, scaled by step size η > 0.",
        citations: [ev(optLectureId, "onb-2", "Update rule · 7:12", 432_000, 474_000)],
      },
      {
        id: "opt-b4",
        type: "heading",
        level: 2,
        text: "2. Curvature, L-Smoothness & Stability",
        citations: [],
      },
      {
        id: "opt-b5",
        type: "equation",
        latex: "f(x_{k+1}) \\le f(x_k) - \\eta\\left(1 - \\frac{L\\eta}{2}\\right)\\|\\nabla f(x_k)\\|_2^2",
        explanation:
          "Descent lemma consequence under L-smoothness: monotonic decrease holds whenever Lη/2 < 1 (i.e., η < 2/L), with η = 1/L minimizing the upper bound.",
        citations: [
          {
            id: "onb-slide-14",
            sourceType: "slide",
            sourceId: "slides-lecture-8",
            label: "Slide 14 · Descent lemma",
            slide: 14,
          },
        ],
      },
      {
        id: "opt-b6",
        type: "reconstruction",
        body:
          "At 43:10, classroom overlap obscured a word before 'step size'. Cross-referencing Slide 14 (Descent lemma) supports the meaning that L-smoothness sets the maximum safe constant step size before monotonic descent fails. Exact spoken wording is not claimed.",
        confidence: 0.78,
        citations: [
          ev(optLectureId, "onb-recon", "Obscured audio · 43:10", 2_590_000, 2_603_000),
          {
            id: "onb-slide-14b",
            sourceType: "slide",
            sourceId: "slides-lecture-8",
            label: "Slide 14 · Descent lemma",
            slide: 14,
          },
        ],
      },
      {
        id: "opt-b7",
        type: "diagram",
        title: "Step-size regimes on an L-smooth valley",
        mermaid:
          "flowchart LR\n  Small[0 < η << 1/L] --> Slow[Slow monotonic descent]\n  Optimal[η ≈ 1/L] --> Fast[Guaranteed rapid descent]\n  Overshoot[η > 2/L] --> Diverge[Valley-crossing divergence]",
        alt: "Small eta descends slowly, eta near 1/L descends rapidly, and eta above 2/L overshoots and diverges.",
        citations: [ev(optLectureId, "onb-4", "Valley response · 18:56", 1_136_000, 1_196_000)],
      },
      {
        id: "opt-b8",
        type: "examCue",
        body: "Professor Chen explicitly emphasized: 'The learning rate is not just a speed dial; it determines whether the procedure is stable at all.'",
        explicit: true,
        citations: [ev(optLectureId, "onb-5", "Explicit cue · 1:19:32", 4_772_000, 4_822_000)],
      },
    ],
    glossary: [
      {
        term: "L-smoothness",
        definition: "Lipschitz bound ||∇f(x) - ∇f(y)||_2 ≤ L||x - y||_2 on gradient variation.",
        conceptId: "concept-smoothness",
      },
      {
        term: "Optimization stability",
        definition: "Regime where step sizes respect local curvature so objective values do not diverge.",
        conceptId: "concept-stability",
      },
    ],
    exercises: [
      {
        id: "ex-opt-1",
        conceptIds: ["concept-learning-rate", "concept-stability"],
        kind: "error_diagnosis",
        difficulty: 3,
        prompt:
          "Training loss oscillates wildly and increases on every epoch of full-batch gradient descent. Diagnose the geometric cause and state the condition on η for an L-smooth loss.",
        hints: [
          "Recall the valley analogy at 18:56.",
          "Inspect the factor (1 - Lη/2) in the descent lemma.",
        ],
        answer:
          "The step size η exceeds the stability threshold 2/L, causing iterates to jump across the valley and amplify error. Reduce η so that 0 < η ≤ 1/L.",
        validation: { method: "symbolic", status: "passed" },
        evidence: [ev(optLectureId, "ex-opt-ev-1", "Professor response · 18:56", 1_136_000, 1_196_000)],
      },
    ],
    summary: [
      "-∇f(x) gives the steepest local descent direction.",
      "L-smoothness bounds curvature and guarantees descent for 0 < η ≤ 1/L.",
      "Step sizes above 2/L break stability and cause valley-crossing divergence.",
    ],
    prerequisites: ["Multivariable chain rule", "Euclidean norms"],
    followUpTopics: ["Heavy-ball momentum", "Adam & diagonal preconditioning"],
    version: 1,
  };

  const optFlashcards: Flashcard[] = [
    {
      id: "fc-opt-1",
      courseId: optCourseId,
      lectureId: optLectureId,
      conceptId: "concept-smoothness",
      kind: "formula",
      front: "Under L-smoothness, what constant step size η minimizes the descent-lemma upper bound?",
      back: "η = 1/L (with monotonic decrease guaranteed for 0 < η < 2/L).",
      citations: [ev(optLectureId, "fc-opt-ev-1", "Obscured interval & Slide 14 · 43:10", 2_590_000, 2_603_000)],
    },
    {
      id: "fc-opt-2",
      courseId: optCourseId,
      lectureId: optLectureId,
      conceptId: "concept-learning-rate",
      kind: "error_correction",
      front: "True or false: Increasing the learning rate η always speeds up convergence if -∇f(x) points toward the minimum.",
      back: "False. Beyond curvature bounds (η > 2/L), iterates overshoot across the valley and can diverge.",
      citations: [ev(optLectureId, "fc-opt-ev-2", "Valley response · 18:56", 1_136_000, 1_196_000)],
    },
  ];

  const mastery: Record<string, MasteryState> = { ...sample.mastery };
  for (const concept of optConcepts) {
    const score = concept.mastery ?? 0.5;
    const incomingPrereqs = optEdges
      .filter((edge) => edge.targetConceptId === concept.id && edge.kind === "PREREQUISITE_OF")
      .map((edge) => edge.sourceConceptId)
      .filter((prereqId) => {
        const prereq = optConcepts.find((item) => item.id === prereqId);
        return (prereq?.mastery ?? 0.5) < 0.65;
      });

    mastery[concept.id] = {
      conceptId: concept.id,
      label: concept.label,
      mastery: score,
      confidence: score >= 0.75 ? 0.84 : 0.62,
      lastReviewedAt: score >= 0.7 ? "2026-10-26T15:00:00.000Z" : null,
      dueAt: score < 0.7 ? dueYesterday : dueTomorrow,
      prerequisiteGapIds: incomingPrereqs,
      commonErrors:
        concept.id === "concept-learning-rate"
          ? ["Treating η purely as a speed multiplier without checking curvature stability"]
          : [],
    };
  }

  return {
    workspace: {
      id: DEFAULT_WORKSPACE_ID,
      name: "Personal Study Notebook",
    },
    courses: [
      sample.course,
      {
        id: optCourseId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        title: "Optimization & Machine Learning",
        code: "CS 341",
        term: "Autumn 2026",
        description: "First-order optimization, smoothness, convergence guarantees, and stability.",
      },
    ],
    lectures: [
      ...sample.lectures,
      {
        id: optLectureId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        courseId: optCourseId,
        title: "Gradient Descent, Smoothness & Step-Size Stability",
        occurredAt: "2026-10-20T14:00:00.000Z",
        durationMs: 4_822_000,
        status: "ready",
        processingProgress: 1,
        professorLabel: "Professor Chen",
        professorConfidence: 0.97,
        topicLabels: ["gradient descent", "L-smoothness", "learning rate", "stability"],
        audioUrl: null,
        transcriptSegmentCount: optTranscript.length,
        sourceAssets: [],
        processingStage: "completed",
        processingError: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    transcripts: {
      ...sample.transcripts,
      [optLectureId]: optTranscript,
    },
    notes: {
      ...sample.notes,
      [optLectureId]: optNotes,
    },
    clips: {
      ...sample.clips,
      [optLectureId]: [],
    },
    inkPages: {
      ...sample.inkPages,
      [optLectureId]: [
        {
          id: "ink-page-opt-1",
          workspaceId: DEFAULT_WORKSPACE_ID,
          lectureId: optLectureId,
          pageNumber: 1,
          paperTemplate: "grid",
          strokes: [],
          updatedAt: nowIso,
        },
      ],
    },
    concepts: {
      [sample.course.id]: sample.concepts,
      [optCourseId]: optConcepts,
    },
    conceptEdges: {
      [sample.course.id]: sample.conceptEdges,
      [optCourseId]: optEdges,
    },
    flashcards: {
      [sample.course.id]: sample.flashcards,
      [optCourseId]: optFlashcards,
    },
    mastery,
    studyEvents: [],
  };
}
