import type {
  AudioClipManifest,
  EvidenceReference,
  NoteDocument,
  TranscriptSegment,
  TranscriptRevision,
} from "@note-kb/contracts";

export const cs230LectureId = "stanford-cs230-prompt-engineering";
export const cs230CourseId = "stanford-cs230";

function transcriptEvidence(
  id: string,
  label: string,
  startMs: number,
  endMs: number,
): EvidenceReference {
  return {
    id,
    sourceType: "transcript",
    sourceId: cs230LectureId,
    label,
    startMs,
    endMs,
  };
}

function revision(
  id: string,
  segmentId: string,
  originalText: string,
  revisedText: string,
  confidence: number,
): TranscriptRevision {
  return {
    id,
    segmentId,
    originalText,
    revisedText,
    reason: "terminology",
    confidence,
    evidence: [
      transcriptEvidence(
        `${id}-evidence`,
        "Correction aligned with lecture context",
        0,
        1,
      ),
    ],
  };
}

export const cs230DemoTranscript: TranscriptSegment[] = [
  {
    id: "soniox-0",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 150,
    endMs: 14_070,
    evidenceText:
      "Production, so let's move to prompt engineering. I'm going to start with an interesting study just to motivate why prompt engineering matters. There is a study from HBS, UPenn,",
    correctedText:
      "Production, so let's move to prompt engineering. I'm going to start with an interesting study just to motivate why prompt engineering matters. There is a study from HBS, UPenn,",
    focusedText:
      "The lecture moves into prompt engineering and opens with research motivating why prompt design matters.",
    confidence: 0.96,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-0", "Opening · 0:00", 150, 14_070)],
  },
  {
    id: "soniox-1",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 16_050,
    endMs: 61_530,
    evidenceText:
      "as well as Harvard Business School, and others—so Yornearton—that took a subset of BCG consultants, individual contributors, split them into three groups. One group had no access to AI, one group had access to, I think it was,PT-4, and then one group had access to the LLM but also a training on how to prompt better.",
    correctedText:
      "as well as Harvard Business School, and others—so Wharton—that took a subset of BCG consultants, individual contributors, split them into three groups. One group had no access to AI, one group had access to, I think it was, GPT-4, and then one group had access to the LLM but also training on how to prompt better.",
    focusedText:
      "A study split BCG consultants into groups with no AI, AI access, and AI plus prompt training.",
    confidence: 0.97,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [
      revision("cs230-rev-1a", "soniox-1", "Yornearton", "Wharton", 0.93),
      revision("cs230-rev-1b", "soniox-1", "PT-4", "GPT-4", 0.95),
    ],
    reconstruction: null,
    evidence: [
      transcriptEvidence("cs230-ev-1", "Jagged frontier study · 0:16", 16_050, 61_530),
    ],
  },
  {
    id: "soniox-2",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 63_150,
    endMs: 108_270,
    evidenceText:
      "not good enough. It's not improving human performance. In fact, it's actually making it worse. And some tasks are within the frontier, meaning that AI is actually significantly improving the performance, the speed, the quality of the consultant. Many tasks fell within, and many tasks fell without, and they shared their insights. But the TL;R is, there is a frontier within which AI is absolutely helping, and one where they call out this behavior of falling asleep at the wheel.",
    correctedText:
      "not good enough. It's not improving human performance. In fact, it's actually making it worse. And some tasks are within the frontier, meaning that AI is actually significantly improving the performance, the speed, the quality of the consultant. Many tasks fell within, and many tasks fell without, and they shared their insights. But the TL;DR is, there is a frontier within which AI is absolutely helping, and one where they call out this behavior of falling asleep at the wheel.",
    focusedText:
      "AI helps inside the jagged frontier, but can worsen outcomes beyond it when people stop reviewing outputs carefully.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [revision("cs230-rev-2", "soniox-2", "TL;R", "TL;DR", 0.94)],
    reconstruction: null,
    evidence: [
      transcriptEvidence("cs230-ev-2", "Frontier risk · 1:03", 63_150, 108_270),
    ],
  },
  {
    id: "soniox-6",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 219_330,
    endMs: 277_710,
    evidenceText:
      "So let's talk about basic prompt design principles. I'm giving you a very simple prompt here. Summarize this document, and then the document is uploaded alongside it. And the model has not much context around what should be the summary, how long should be the summary, what should it talk about, et cetera.",
    correctedText:
      "So let's talk about basic prompt design principles. I'm giving you a very simple prompt here. Summarize this document, and then the document is uploaded alongside it. And the model has not much context around what should be the summary, how long should be the summary, what should it talk about, et cetera.",
    focusedText:
      "Underspecified prompts fail because the model lacks audience, length, emphasis, and success criteria.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [
      transcriptEvidence("cs230-ev-6", "Prompt design principles · 3:39", 219_330, 277_710),
    ],
  },
  {
    id: "soniox-16",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 334_230,
    endMs: 350_250,
    evidenceText:
      "OK. Critique your own project. So you're using reflection. So you might actually do one output and then ask it to critique it and then give it back.",
    correctedText:
      "OK. Critique your own project. So you're using reflection. So you might actually do one output and then ask it to critique it and then give it back.",
    focusedText:
      "Reflection is framed as generate, critique, then revise.",
    confidence: 0.98,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-16", "Reflection · 5:34", 334_230, 350_250)],
  },
  {
    id: "soniox-21",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 360_690,
    endMs: 401_370,
    evidenceText:
      "this is actually a popular method that's been shown in research that it improves. You could actually give a clear instruction and also encourage the model to think step by step. Approach the task step by step and do not skip any step.",
    correctedText:
      "this is actually a popular method that's been shown in research that it improves. You could actually give a clear instruction and also encourage the model to think step by step. Approach the task step by step and do not skip any step.",
    focusedText:
      "Step-by-step prompting gives explicit decomposition and prevents skipped reasoning steps.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-21", "Step-by-step prompting · 6:00", 360_690, 401_370)],
  },
  {
    id: "soniox-29",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 677_070,
    endMs: 752_850,
    evidenceText:
      "Few-shot prompts are very popular. And in fact, for AI startups that are slightly more sophisticated, you might see them keep a prompt up to date. Whenever a user says something, and they might have a human label it and then add it as a few-shot in their relevant prompt in their code base.",
    correctedText:
      "Few-shot prompts are very popular. And in fact, for AI startups that are slightly more sophisticated, you might see them keep a prompt up to date. Whenever a user says something, and they might have a human label it and then add it as a few-shot in their relevant prompt in their code base.",
    focusedText:
      "Few-shot examples can act like a lightweight dataset embedded directly in the prompt.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-29", "Few-shot alignment · 11:17", 677_070, 752_850)],
  },
  {
    id: "soniox-39",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 903_750,
    endMs: 950_670,
    evidenceText:
      "because think about it. There's multiple steps that you have listed, and everything is embedded in the same prompt. And if you wanted to debug step by step and know which step is weaker, you couldn't. You would have everything mixed together. So one advantage of chaining is you would separate the prompts so that you can debug them separately.",
    correctedText:
      "because think about it. There's multiple steps that you have listed, and everything is embedded in the same prompt. And if you wanted to debug step by step and know which step is weaker, you couldn't. You would have everything mixed together. So one advantage of chaining is you would separate the prompts so that you can debug them separately.",
    focusedText:
      "Chaining separates a workflow into inspectable stages, making weak steps easier to debug.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-39", "Chaining for debugging · 15:03", 903_750, 950_670)],
  },
  {
    id: "soniox-50",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 1_064_730,
    endMs: 1_138_650,
    evidenceText:
      "I see. Iy do we need the three steps? Yeah, I mean, think about it. The intermediate output is what you want to see. Like, if I'm debugging the first approach, the way I would do it is I would capture user insights.",
    correctedText:
      "I see. Why do we need the three steps? Yeah, I mean, think about it. The intermediate output is what you want to see. Like, if I'm debugging the first approach, the way I would do it is I would capture user insights.",
    focusedText:
      "The value of chaining is that intermediate outputs become visible and evaluable.",
    confidence: 0.99,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [revision("cs230-rev-50", "soniox-50", "Iy", "Why", 0.92)],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-50", "Why separate chain steps · 17:44", 1_064_730, 1_138_650)],
  },
  {
    id: "soniox-59",
    lectureId: cs230LectureId,
    speakerId: "speaker-professor",
    speakerLabel: "Instructor",
    speakerRole: "professor",
    turnKind: "professor_speech",
    startMs: 1_265_370,
    endMs: 1_326_510,
    evidenceText:
      "One approach is to use platforms. Like at Worcera, our team uses a platform called PromptFoo that allows you to actually automate part of this testing.",
    correctedText:
      "One approach is to use platforms. Like at Workera, our team uses a platform called PromptFoo that allows you to actually automate part of this testing.",
    focusedText:
      "PromptFoo is used as an example of automated prompt testing and comparison.",
    confidence: 0.98,
    speakerConfidence: 0.99,
    overlapped: false,
    collapsedInFocusedView: false,
    revisions: [revision("cs230-rev-59", "soniox-59", "Worcera", "Workera", 0.95)],
    reconstruction: null,
    evidence: [transcriptEvidence("cs230-ev-59", "Prompt evaluation · 21:05", 1_265_370, 1_326_510)],
  },
];

export const cs230DemoClips: AudioClipManifest[] = [
  {
    id: "cs230-clip-intro",
    lectureId: cs230LectureId,
    title: "Why prompt engineering matters",
    startMs: 150,
    endMs: 14_070,
    speakerId: "speaker-professor",
    transcript: cs230DemoTranscript[0]?.correctedText ?? "",
    localObjectKey: null,
    cloudUrl: "/demo/cs230/prompt-engineering-intro.opus",
    checksum: "demo-cs230-clip-1",
    conceptIds: ["concept-prompt-engineering"],
    evidence: [transcriptEvidence("cs230-clip-ev-1", "Opening · 0:00", 150, 14_070)],
  },
  {
    id: "cs230-clip-frontier",
    lectureId: cs230LectureId,
    title: "The jagged frontier study",
    startMs: 16_050,
    endMs: 61_530,
    speakerId: "speaker-professor",
    transcript: cs230DemoTranscript[1]?.correctedText ?? "",
    localObjectKey: null,
    cloudUrl: "/demo/cs230/jagged-frontier.opus",
    checksum: "demo-cs230-clip-2",
    conceptIds: ["concept-jagged-frontier"],
    evidence: [transcriptEvidence("cs230-clip-ev-2", "Study setup · 0:16", 16_050, 61_530)],
  },
  {
    id: "cs230-clip-risk",
    lectureId: cs230LectureId,
    title: "When AI makes work worse",
    startMs: 63_150,
    endMs: 108_270,
    speakerId: "speaker-professor",
    transcript: cs230DemoTranscript[2]?.correctedText ?? "",
    localObjectKey: null,
    cloudUrl: "/demo/cs230/frontier-risk.opus",
    checksum: "demo-cs230-clip-3",
    conceptIds: ["concept-human-review"],
    evidence: [transcriptEvidence("cs230-clip-ev-3", "Beyond the frontier · 1:03", 63_150, 108_270)],
  },
];

export const cs230DemoNotes = {
  blocks: [
    {
      id: "cs230-note-heading",
      type: "heading",
      level: 2,
      text: "Prompt engineering: what to capture",
      citations: [],
    },
    {
      id: "cs230-note-frontier",
      type: "definition",
      term: "Jagged frontier",
      definition:
        "A boundary where some tasks are improved by AI while nearby tasks can degrade if the human stops reviewing the output.",
      citations: [transcriptEvidence("cs230-note-ev-frontier", "Frontier discussion · 1:03", 63_150, 108_270)],
    },
    {
      id: "cs230-note-template",
      type: "example",
      title: "Prompt design checklist",
      body:
        "A stronger prompt gives the model the role, task, audience, output format, constraints, and examples.",
      steps: [
        "Specify the audience and desired level of detail.",
        "Constrain the output shape before asking for generation.",
        "Add examples when the classification or style is subjective.",
      ],
      citations: [transcriptEvidence("cs230-note-ev-design", "Prompt design principles · 3:39", 219_330, 277_710)],
    },
    {
      id: "cs230-note-chaining",
      type: "explanation",
      title: "Why chaining helps",
      text:
        "Splitting a workflow into prompts exposes intermediate outputs, making it easier to debug the weakest step instead of only grading the final result.",
      citations: [transcriptEvidence("cs230-note-ev-chain", "Chaining · 15:03", 903_750, 950_670)],
    },
    {
      id: "cs230-note-eval",
      type: "warning",
      title: "Evaluation is part of the prompt",
      body:
        "Manual review builds intuition early; scalable systems eventually need repeatable tests, rubrics, and model comparisons.",
      citations: [transcriptEvidence("cs230-note-ev-eval", "Prompt evaluation · 21:05", 1_265_370, 1_326_510)],
    },
  ],
} satisfies Pick<NoteDocument, "blocks">;

export const cs230DemoStudyCards = [
  {
    label: "Concept",
    title: "Jagged frontier",
    detail: "Know when AI improves work and when human review becomes more important.",
  },
  {
    label: "Technique",
    title: "Few-shot prompting",
    detail: "Use examples to align subjective outputs without changing model weights.",
  },
  {
    label: "Workflow",
    title: "Chaining",
    detail: "Separate prompts so intermediate outputs can be inspected and improved.",
  },
  {
    label: "Evaluation",
    title: "Rubrics and judges",
    detail: "Compare prompts with human review, rubrics, and automated LLM judges.",
  },
];

export const cs230DemoCorrections = cs230DemoTranscript
  .flatMap((segment) =>
    segment.revisions.map((item) => ({
      id: item.id,
      at: segment.startMs,
      before: item.originalText,
      after: item.revisedText,
      confidence: item.confidence,
    })),
  );

export const cs230DemoStats = {
  sourceLabel: "Stanford CS230 lecture excerpt",
  topic: "Prompt engineering",
  durationMs: 1_592_430,
  processedSegments: 72,
  displayedSegments: cs230DemoTranscript.length,
  clipCount: cs230DemoClips.length,
  provider: "Soniox STT",
};
