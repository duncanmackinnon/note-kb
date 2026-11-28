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
  const courseId = scopeId(workspaceId, "course-cs230");
  const lectureId = scopeId(workspaceId, "lecture-cs230-prompt-engineering");
  const sid = (base: string) => scopeId(workspaceId, base);
  const nowIso = new Date().toISOString();
  const dueYesterday = "2026-10-28T12:00:00.000Z";
  const dueTomorrow = "2026-10-30T12:00:00.000Z";

  const cFrontier = sid("c-cs230-frontier");
  const cComplacency = sid("c-cs230-complacency");
  const cSpec = sid("c-cs230-spec");
  const cFewshot = sid("c-cs230-fewshot");
  const cReflection = sid("c-cs230-reflection");
  const cChaining = sid("c-cs230-chaining");
  const cEval = sid("c-cs230-eval");

  const transcript: TranscriptSegment[] = [
    {
      id: sid("cs230-seg-0"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 150,
      endMs: 15_500,
      evidenceText:
        "Production, so let's move to prompt engineering. I'm going to start with an interesting study just to motivate why prompt engineering matters. There is a study from HBS, UPenn,",
      correctedText:
        "Production: so let's move to prompt engineering. I'm going to start with an interesting study just to motivate why prompt engineering matters. There is a study from HBS and UPenn,",
      focusedText:
        "Let's move to prompt engineering, starting with a field study from HBS and UPenn motivating why prompt design matters.",
      confidence: 0.96,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-0"), "Opening · 0:00", 150, 15_500)],
    },
    {
      id: sid("cs230-seg-1"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 15_600,
      endMs: 64_000,
      evidenceText:
        "as well as Harvard Business School, and others, so Yornearton, that took a subset of BCG consultants, individual contributors, split them into three groups. One group had no access to AI, one group had access to, I think it was, PT-4, and then one group had access to the LLM but also a training on how to prompt better.",
      correctedText:
        "as well as Harvard Business School and others (Wharton) that took a subset of BCG consultants, individual contributors, split them into three groups. One group had no access to AI, one group had access to, I think it was, GPT-4, and then one group had access to the LLM paired with training on how to prompt better.",
      focusedText:
        "The Wharton/HBS study split BCG consultants into three cohorts: no AI access, GPT-4 access alone, and GPT-4 access paired with structured prompting training.",
      confidence: 0.97,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [
        rev(lectureId, sid("cs230-rev-1a"), sid("cs230-seg-1"), "Yornearton", "Wharton", "terminology", 0.94, 15_600, 64_000),
        rev(lectureId, sid("cs230-rev-1b"), sid("cs230-seg-1"), "PT-4", "GPT-4", "terminology", 0.96, 15_600, 64_000),
      ],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-1"), "BCG study setup · 0:15", 15_600, 64_000)],
    },
    {
      id: sid("cs230-seg-2"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 64_100,
      endMs: 112_100,
      evidenceText:
        "not good enough. It's not improving human performance. In fact, it's actually making it worse. And some tasks are within the frontier, meaning that AI is actually significantly improving the performance, the speed, the quality of the consultant. Many tasks fell within, and many tasks fell without, and they shared their insights. But the TL;R is, there is a frontier within which AI is absolutely helping, and one where they call out this behavior of falling asleep at the wheel.",
      correctedText:
        "not good enough. It's not improving human performance. In fact, it's actually making it worse. And some tasks are within the frontier, meaning that AI is actually significantly improving the performance, the speed, and the quality of the consultant. Many tasks fell within, and many tasks fell outside, and they shared their insights. But the TL;DR is: there is a frontier within which AI is absolutely helping, and one where they call out this behavior of falling asleep at the wheel.",
      focusedText:
        "Inside the jagged capability frontier, AI improves speed and quality; outside the frontier, uncritical reliance ('falling asleep at the wheel') actively degrades human performance.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [
        rev(lectureId, sid("cs230-rev-2"), sid("cs230-seg-2"), "TL;R", "TL;DR", "terminology", 0.95, 64_100, 112_100),
      ],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-2"), "Jagged frontier & complacency · 1:04", 64_100, 112_100)],
    },
    {
      id: sid("cs230-seg-3"),
      lectureId,
      speakerId: "speaker-cs230-student-logistics",
      speakerLabel: "Student",
      speakerRole: "student",
      turnKind: "administrative_exchange",
      startMs: 198_000,
      endMs: 209_000,
      evidenceText: "Quick check, are the milestone rubrics posted on Canvas tonight or Friday?",
      correctedText: "Quick check: are the milestone rubrics posted on Canvas tonight or Friday?",
      focusedText: null,
      confidence: 0.91,
      speakerConfidence: 0.89,
      overlapped: false,
      collapsedInFocusedView: true,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-3"), "Logistics check · 3:18", 198_000, 209_000)],
    },
    {
      id: sid("cs230-seg-4"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 219_330,
      endMs: 277_710,
      evidenceText:
        "So let's talk about basic prompt design principles. I'm giving you a very simple prompt here. Summarize this document, and then the document is uploaded alongside it. And the model has not much context around what should be the summary, how long should be the summary, what should it talk about, et cetera.",
      correctedText:
        "So let's talk about basic prompt design principles. I'm giving you a very simple prompt here: 'Summarize this document,' and then the document is uploaded alongside it. And the model has very little context around what the summary should be, how long it should be, what it should focus on, et cetera.",
      focusedText:
        "Underspecified prompts ('Summarize this document') fail because the model lacks target audience, length constraints, focus criteria, and output format.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-4"), "Prompt specification · 3:39", 219_330, 277_710)],
    },
    {
      id: sid("cs230-seg-5"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 334_230,
      endMs: 350_250,
      evidenceText:
        "OK. Critique your own project. So you're using reflection. So you might actually do one output and then ask it to critique it and then give it back.",
      correctedText:
        "OK: critique your own output. So you're using reflection: you generate an initial draft, ask the model to critique it against criteria, and then revise.",
      focusedText:
        "Reflection loops separate generation from critique and revision to catch omissions.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-5"), "Reflection loop · 5:34", 334_230, 350_250)],
    },
    {
      id: sid("cs230-seg-6"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 360_690,
      endMs: 401_370,
      evidenceText:
        "this is actually a popular method that's been shown in research that it improves. You could actually give a clear instruction and also encourage the model to think step by step. Approach the task step by step and do not skip any step.",
      correctedText:
        "This is a popular method shown in research to improve accuracy: give a clear instruction and encourage the model to reason step by step. Approach the task step by step and do not skip any step.",
      focusedText:
        "Explicit step-by-step decomposition allocates intermediate computation and reduces skipped reasoning steps.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-6"), "Step-by-step decomposition · 6:00", 360_690, 401_370)],
    },
    {
      id: sid("cs230-seg-7"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 677_070,
      endMs: 752_850,
      evidenceText:
        "Few-shot prompts are very popular. And in fact, for AI startups that are slightly more sophisticated, you might see them keep a prompt up to date. Whenever a user says something, and they might have a human label it and then add it as a few-shot in their relevant prompt in their code base.",
      correctedText:
        "Few-shot prompts are very popular. For production AI teams, you often see them curate living few-shot examples: whenever a tricky user edge case appears, a human labels it and adds it to the prompt in the codebase.",
      focusedText:
        "Curated few-shot examples act as an in-context labeled dataset for edge cases without fine-tuning weights.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-7"), "Few-shot curation · 11:17", 677_070, 752_850)],
    },
    {
      id: sid("cs230-seg-8"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 903_750,
      endMs: 950_670,
      evidenceText:
        "because think about it. There's multiple steps that you have listed, and everything is embedded in the same prompt. And if you wanted to debug step by step and know which step is weaker, you couldn't. You would have everything mixed together. So one advantage of chaining is you would separate the prompts so that you can debug them separately.",
      correctedText:
        "Because think about it: if multiple steps are embedded in one monolithic prompt and you want to debug which stage is failing, everything is entangled. One major advantage of prompt chaining is separating stages so you can inspect and debug intermediate outputs independently.",
      focusedText:
        "Prompt chaining isolates multi-stage workflows into inspectable steps so failures can be localized and evaluated independently.",
      confidence: 0.99,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-8"), "Prompt chaining · 15:03", 903_750, 950_670)],
    },
    {
      id: sid("cs230-seg-9"),
      lectureId,
      speakerId: "speaker-cs230-prof",
      speakerLabel: "Instructor",
      speakerRole: "professor",
      turnKind: "professor_speech",
      startMs: 1_265_370,
      endMs: 1_326_510,
      evidenceText:
        "One approach is to use platforms. Like at Worcera, our team uses a platform called PromptFoo that allows you to actually automate part of this testing.",
      correctedText:
        "One approach is systematic evaluation tooling: for instance, at Workera, our team uses PromptFoo to automate prompt regression testing across test cases.",
      focusedText:
        "Systematic prompt engineering pairs rubrics and automated evaluation harnesses (such as PromptFoo) to prevent regressions.",
      confidence: 0.98,
      speakerConfidence: 0.99,
      overlapped: false,
      collapsedInFocusedView: false,
      revisions: [
        rev(lectureId, sid("cs230-rev-9"), sid("cs230-seg-9"), "Worcera", "Workera", "terminology", 0.95, 1_265_370, 1_326_510),
      ],
      reconstruction: null,
      evidence: [ev(lectureId, sid("cs230-ev-9"), "Automated evaluation · 21:05", 1_265_370, 1_326_510)],
    },
  ];

  const clipIntroId = sid("cs230-clip-intro");
  const clipFrontierId = sid("cs230-clip-frontier");
  const clipRiskId = sid("cs230-clip-risk");

  const clips: AudioClipManifest[] = [
    {
      id: clipIntroId,
      lectureId,
      title: "Motivating prompt engineering",
      startMs: 150,
      endMs: 15_500,
      speakerId: "speaker-cs230-prof",
      transcript: transcript[0]!.correctedText,
      localObjectKey: null,
      cloudUrl: "/demo/cs230/prompt-engineering-intro.opus",
      checksum: "sha256:cs230-intro",
      conceptIds: [cSpec],
      evidence: [ev(lectureId, sid("cs230-clip-ev-1"), "Opening · 0:00", 150, 15_500)],
    },
    {
      id: clipFrontierId,
      lectureId,
      title: "Wharton/BCG three-cohort study",
      startMs: 15_600,
      endMs: 64_000,
      speakerId: "speaker-cs230-prof",
      transcript: transcript[1]!.correctedText,
      localObjectKey: null,
      cloudUrl: "/demo/cs230/jagged-frontier.opus",
      checksum: "sha256:cs230-frontier",
      conceptIds: [cFrontier],
      evidence: [ev(lectureId, sid("cs230-clip-ev-2"), "BCG study · 0:15", 15_600, 64_000)],
    },
    {
      id: clipRiskId,
      lectureId,
      title: "Falling asleep at the wheel outside the frontier",
      startMs: 64_100,
      endMs: 112_100,
      speakerId: "speaker-cs230-prof",
      transcript: transcript[2]!.correctedText,
      localObjectKey: null,
      cloudUrl: "/demo/cs230/frontier-risk.opus",
      checksum: "sha256:cs230-risk",
      conceptIds: [cFrontier, cComplacency],
      evidence: [ev(lectureId, sid("cs230-clip-ev-3"), "Frontier risk · 1:04", 64_100, 112_100)],
    },
  ];

  const noteDoc: NoteDocument = {
    id: sid("notes-cs230-prompt-engineering"),
    lectureId,
    title: "Prompt Engineering, Chaining & the Jagged Frontier",
    theme: "academic",
    learningObjectives: [
      "Distinguish tasks inside vs. outside an LLM's jagged capability frontier.",
      "Transform underspecified prompts into constrained specifications with role, format, and few-shot examples.",
      "Decompose monolithic prompts into debuggable chains and automated evaluation suites.",
    ],
    overview:
      "Empirical studies show LLM assistance is uneven across seemingly similar tasks. Effective engineering pairs explicit context specification, structured reasoning patterns (decomposition, reflection, few-shot examples), modular prompt chains, and automated regression harnesses.",
    blocks: [
      {
        id: sid("cs230-b1"),
        type: "heading",
        level: 2,
        text: "1. The Jagged Frontier & Human Oversight",
        citations: [],
      },
      {
        id: sid("cs230-b2"),
        type: "definition",
        term: "Jagged capability frontier",
        definition:
          "An irregular boundary in task space: inside the frontier, LLMs substantially increase speed and output quality; outside the frontier, plausible-sounding errors degrade human performance when operators stop verifying results.",
        citations: [
          ev(lectureId, sid("cs230-nb-1"), "BCG study · 0:15", 15_600, 64_000),
          ev(lectureId, sid("cs230-nb-2"), "Frontier risk · 1:04", 64_100, 112_100),
        ],
      },
      {
        id: sid("cs230-b3"),
        type: "audioClip",
        clipId: clipRiskId,
        caption: "Instructor on 'falling asleep at the wheel' outside the capability frontier",
        citations: [ev(lectureId, sid("cs230-nb-3"), "Audio · 1:04 to 1:52", 64_100, 112_100)],
      },
      {
        id: sid("cs230-b4"),
        type: "transcriptExcerpt",
        speaker: "Instructor",
        startMs: 64_100,
        text: "There is a frontier within which AI is absolutely helping, and one where they call out this behavior of falling asleep at the wheel.",
        citations: [ev(lectureId, sid("cs230-nb-4"), "Verbatim excerpt · 1:04", 64_100, 112_100)],
      },
      {
        id: sid("cs230-b5"),
        type: "heading",
        level: 2,
        text: "2. Prompt Specification, Reflection & Few-Shot Curation",
        citations: [],
      },
      {
        id: sid("cs230-b6"),
        type: "example",
        title: "Repairing an underspecified summarization prompt",
        body: "Asking 'Summarize this document' leaves length, audience, and evaluation criteria ambiguous.",
        steps: [
          "Define audience, domain role, and decision context.",
          "Specify exact output structure, length bounds, and required sections.",
          "Attach labeled few-shot edge cases harvested from real production failures.",
        ],
        citations: [
          ev(lectureId, sid("cs230-nb-5"), "Prompt principles · 3:39", 219_330, 277_710),
          ev(lectureId, sid("cs230-nb-6"), "Few-shot curation · 11:17", 677_070, 752_850),
        ],
      },
      {
        id: sid("cs230-b7"),
        type: "heading",
        level: 2,
        text: "3. Modular Chaining & Automated Evaluation",
        citations: [],
      },
      {
        id: sid("cs230-b8"),
        type: "diagram",
        title: "Prompt chaining vs. monolithic prompt debugging",
        mermaid:
          "flowchart LR\n  Input[User Input] --> Step1[Extract Signals]\n  Step1 --> Inspect1[Inspect Intermediate JSON]\n  Inspect1 --> Step2[Draft Response]\n  Step2 --> Critique[Reflection & Rubric Eval]",
        alt: "Input flows through signal extraction, intermediate JSON inspection, response drafting, and rubric evaluation.",
        citations: [ev(lectureId, sid("cs230-nb-7"), "Chaining · 15:03", 903_750, 950_670)],
      },
      {
        id: sid("cs230-b9"),
        type: "warning",
        title: "Do not ship prompt edits on intuition alone",
        body: "Ad-hoc spot checks help early exploration, but production prompts require repeatable test matrices and automated harnesses (e.g., PromptFoo) to catch regressions.",
        citations: [ev(lectureId, sid("cs230-nb-8"), "Evaluation · 21:05", 1_265_370, 1_326_510)],
      },
    ],
    glossary: [
      {
        term: "Jagged frontier",
        definition: "Uneven boundary separating tasks where LLMs boost performance from tasks where they degrade it.",
        conceptId: cFrontier,
      },
      {
        term: "Prompt chaining",
        definition: "Decomposing a complex task into sequential prompts with inspectable intermediate artifacts.",
        conceptId: cChaining,
      },
    ],
    exercises: [
      {
        id: sid("ex-cs230-1"),
        conceptIds: [cChaining, cEval],
        kind: "error_diagnosis",
        difficulty: 3,
        prompt:
          "A team embeds extraction, classification, and customer email drafting inside a single 1,800-word prompt. Accuracy drops on edge cases, and engineers cannot tell why. What structural change did the lecture recommend and why?",
        hints: [
          "Consider what happens to intermediate reasoning when all instructions share one prompt.",
          "How do you isolate which stage is weakest?",
        ],
        answer:
          "Split the monolithic prompt into a prompt chain so each stage produces an inspectable intermediate output (e.g., extracted user insights first, then classification, then drafting) that can be debugged and evaluated independently.",
        validation: { method: "human", status: "passed" },
        evidence: [ev(lectureId, sid("ex-cs230-ev-1"), "Chaining · 15:03", 903_750, 950_670)],
      },
      {
        id: sid("ex-cs230-2"),
        conceptIds: [cFrontier, cComplacency],
        kind: "explanation",
        difficulty: 2,
        prompt:
          "In the HBS/Wharton BCG study, why did access to GPT-4 make consultant performance worse on certain tasks?",
        hints: ["Recall the phrase 'falling asleep at the wheel'."],
        answer:
          "For tasks outside the model's jagged capability frontier, the LLM produced fluent but flawed outputs, and consultants over-relied on them without critical verification.",
        validation: { method: "human", status: "passed" },
        evidence: [ev(lectureId, sid("ex-cs230-ev-2"), "Frontier risk · 1:04", 64_100, 112_100)],
      },
    ],
    summary: [
      "AI assistance helps inside the jagged frontier but hurts outside it when humans stop verifying.",
      "Strong prompts specify audience, format, constraints, and living few-shot examples.",
      "Chaining exposes intermediate states for targeted debugging and automated evaluation.",
    ],
    prerequisites: ["Transformer inference basics", "Zero-shot vs. in-context learning"],
    followUpTopics: ["Retrieval-augmented generation", "LLM-as-a-judge calibration"],
    version: 1,
  };

  const concepts: Concept[] = [
    {
      id: cFrontier,
      courseId,
      label: "Jagged Frontier",
      kind: "concept",
      description: "Irregular boundary where LLMs excel on some tasks yet fail on seemingly similar ones.",
      mastery: 0.82,
      evidence: [ev(lectureId, sid("cev-1"), "BCG study · 0:15", 15_600, 64_000)],
    },
    {
      id: cComplacency,
      courseId,
      label: "Automation Complacency",
      kind: "misconception",
      description: "'Falling asleep at the wheel': accepting fluent LLM outputs without verification outside the frontier.",
      mastery: 0.74,
      evidence: [ev(lectureId, sid("cev-2"), "Frontier risk · 1:04", 64_100, 112_100)],
    },
    {
      id: cSpec,
      courseId,
      label: "Context Specification",
      kind: "procedure",
      description: "Supplying explicit audience, length, output schema, and focus constraints in a prompt.",
      mastery: 0.88,
      evidence: [ev(lectureId, sid("cev-3"), "Prompt principles · 3:39", 219_330, 277_710)],
    },
    {
      id: cFewshot,
      courseId,
      label: "Few-Shot Curation",
      kind: "procedure",
      description: "Maintaining labeled production edge cases directly inside prompts as in-context demonstrations.",
      mastery: 0.61,
      evidence: [ev(lectureId, sid("cev-4"), "Few-shot · 11:17", 677_070, 752_850)],
    },
    {
      id: cReflection,
      courseId,
      label: "Reflection Loop",
      kind: "procedure",
      description: "Generating an initial artifact, critiquing it against explicit criteria, and revising.",
      mastery: 0.68,
      evidence: [ev(lectureId, sid("cev-5"), "Reflection · 5:34", 334_230, 350_250)],
    },
    {
      id: cChaining,
      courseId,
      label: "Prompt Chaining",
      kind: "concept",
      description: "Splitting multi-step workflows into sequential prompts with inspectable intermediate outputs.",
      mastery: 0.48,
      evidence: [ev(lectureId, sid("cev-6"), "Chaining · 15:03", 903_750, 950_670)],
    },
    {
      id: cEval,
      courseId,
      label: "Automated Prompt Evaluation",
      kind: "procedure",
      description: "Testing prompts systematically against benchmark cases and rubrics (e.g., PromptFoo).",
      mastery: 0.42,
      evidence: [ev(lectureId, sid("cev-7"), "Prompt evaluation · 21:05", 1_265_370, 1_326_510)],
    },
  ];

  const conceptEdges: ConceptEdge[] = [
    {
      id: sid("ce-cs230-1"),
      sourceConceptId: cFrontier,
      targetConceptId: cComplacency,
      kind: "CAUSES",
      confidence: 0.94,
      evidence: [],
    },
    {
      id: sid("ce-cs230-2"),
      sourceConceptId: cSpec,
      targetConceptId: cFewshot,
      kind: "PREREQUISITE_OF",
      confidence: 0.91,
      evidence: [],
    },
    {
      id: sid("ce-cs230-3"),
      sourceConceptId: cSpec,
      targetConceptId: cChaining,
      kind: "PREREQUISITE_OF",
      confidence: 0.93,
      evidence: [],
    },
    {
      id: sid("ce-cs230-4"),
      sourceConceptId: cReflection,
      targetConceptId: cChaining,
      kind: "PART_OF",
      confidence: 0.88,
      evidence: [],
    },
    {
      id: sid("ce-cs230-5"),
      sourceConceptId: cChaining,
      targetConceptId: cEval,
      kind: "PREREQUISITE_OF",
      confidence: 0.95,
      evidence: [],
    },
  ];

  const flashcards: Flashcard[] = [
    {
      id: sid("fc-cs230-1"),
      courseId,
      lectureId,
      conceptId: cFrontier,
      kind: "atomic",
      front: "What is the 'jagged frontier' of LLM capabilities?",
      back: "An uneven boundary in task space where AI significantly boosts human speed and quality on tasks inside the boundary, while degrading outcomes on similar-looking tasks outside it.",
      citations: [ev(lectureId, sid("fc-ev-1"), "Frontier risk · 1:04", 64_100, 112_100)],
    },
    {
      id: sid("fc-cs230-2"),
      courseId,
      lectureId,
      conceptId: cChaining,
      kind: "explanation",
      front: "Why does prompt chaining make LLM systems easier to debug than a single long prompt?",
      back: "Chaining exposes intermediate outputs between stages, letting engineers localize which specific step failed and evaluate each stage independently.",
      citations: [ev(lectureId, sid("fc-ev-2"), "Chaining · 15:03", 903_750, 950_670)],
    },
    {
      id: sid("fc-cs230-3"),
      courseId,
      lectureId,
      conceptId: cEval,
      kind: "atomic",
      front: "How do production AI teams prevent regressions when iterating on prompts and few-shot examples?",
      back: "By maintaining labeled edge-case datasets and running automated prompt evaluation suites (such as PromptFoo) with rubrics or model judges.",
      citations: [ev(lectureId, sid("fc-ev-3"), "Evaluation · 21:05", 1_265_370, 1_326_510)],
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
        concept.id === cComplacency
          ? ["Assuming high fluency implies factual reliability outside the capability frontier"]
          : [],
    };
  }

  const course: Course = {
    id: courseId,
    workspaceId,
    title: "Deep Learning",
    code: "CS 230",
    term: "Sample Lecture",
    description: "Applied deep learning, prompt chaining, and systematic evaluation.",
  };

  const lectureRecord: StoredLectureRecord = {
    id: lectureId,
    workspaceId,
    courseId,
    title: "Prompt Engineering, Chaining & the Jagged Frontier",
    occurredAt: "2026-10-22T16:30:00.000Z",
    durationMs: 1_326_510,
    status: "ready",
    processingProgress: 1,
    professorLabel: "Instructor",
    professorConfidence: 0.98,
    topicLabels: ["jagged frontier", "prompt specification", "chaining", "evaluation"],
    audioUrl: "/demo/cs230/lecture-opening.opus",
    transcriptSegmentCount: transcript.length,
    sourceAssets: [
      {
        id: sid("asset-cs230-audio"),
        lectureId,
        kind: "audio",
        fileName: "cs230-lecture-opening.opus",
        mimeType: "audio/ogg; codecs=opus",
        byteSize: 673_890,
        sha256: "seeded-cs230-opening-opus",
        localFilePath: null,
        publicUrl: "/demo/cs230/lecture-opening.opus",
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
          id: sid("ink-page-cs230-1"),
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
