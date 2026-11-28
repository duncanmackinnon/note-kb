import type {
  AudioClipManifest,
  EvidenceReference,
  MasteryState,
  NoteBlock,
  QueryRequest,
  QueryResponse,
  StudyEventRecord,
  StudyReviewRequest,
  TranscriptSegment,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";

import { synthesizeGroundedAnswerWithAi } from "./ai-pipeline";
import type { WorkspaceStoreData } from "./store/seed-data";

const QUERY_STOPWORDS = new Set([
  "a", "about", "an", "and", "are", "as", "at", "be", "by", "can", "did", "do",
  "does", "explain", "find", "for", "from", "give", "how", "i", "in", "is", "it",
  "lecture", "me", "moment", "of", "on", "or", "professor", "said", "say", "show",
  "tell", "that", "the", "this", "to", "was", "what", "when", "where", "which",
  "who", "why", "with",
]);

function stemToken(word: string): string {
  let token = word.toLowerCase().replace(/[^a-z0-9η∇-]/g, "");
  if (token.length > 5 && token.endsWith("ing")) token = token.slice(0, -3);
  else if (token.length > 5 && token.endsWith("tion")) token = token.slice(0, -3);
  else if (token.length > 4 && token.endsWith("ness")) token = token.slice(0, -4);
  else if (token.length > 4 && token.endsWith("ies")) token = `${token.slice(0, -3)}y`;
  else if (token.length > 4 && token.endsWith("es")) token = token.slice(0, -2);
  else if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) token = token.slice(0, -1);
  return token;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9η∇-]+/)
    .map(stemToken)
    .filter((token) => token.length >= 2 && !QUERY_STOPWORDS.has(token));
}

function parseQueryTimestampMs(question: string): number | null {
  const match = question.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
  if (!match?.[1] || !match[2]) return null;
  if (match[3]) {
    return (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000;
  }
  return (Number(match[1]) * 60 + Number(match[2])) * 1000;
}

function noteBlockText(block: NoteBlock): string {
  switch (block.type) {
    case "heading":
      return block.text;
    case "explanation":
      return `${block.title ?? ""} ${block.text}`.trim();
    case "definition":
      return `${block.term}: ${block.definition}`;
    case "equation":
      return `Equation ${block.latex}: ${block.explanation}`;
    case "example":
      return `${block.title}: ${block.body} ${block.steps.join(" ")}`;
    case "warning":
      return `${block.title}: ${block.body}`;
    case "examCue":
      return block.body;
    case "diagram":
      return `${block.title}: ${block.alt}`;
    case "code":
      return `${block.explanation} ${block.code}`;
    case "transcriptExcerpt":
      return block.text;
    case "audioClip":
      return block.caption;
    case "reconstruction":
      return `[Contextual reconstruction] ${block.body}`;
  }
}

type ScoredSegment = {
  segment: TranscriptSegment;
  lectureTitle: string;
  score: number;
};

type ScoredBlock = {
  block: NoteBlock;
  lectureId: string;
  lectureTitle: string;
  score: number;
};

function scoreTokenOverlap(queryTokens: string[], rawQueryLower: string, docText: string): number {
  if (queryTokens.length === 0) return 0.1;
  const docLower = docText.toLowerCase();
  const docTokens = tokenize(docText);
  if (docTokens.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const t of docTokens) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }

  const k1 = 1.4;
  const b = 0.75;
  const avgLen = 28;
  let score = 0;

  for (const qt of queryTokens) {
    const tf = counts.get(qt) ?? 0;
    if (tf > 0) {
      const norm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docTokens.length / avgLen)));
      score += norm;
    } else {
      // Substring prefix match bonus
      const partial = docTokens.some((dt) => dt.startsWith(qt) || qt.startsWith(dt));
      if (partial) score += 0.45;
    }
  }

  if (rawQueryLower.length >= 5 && docLower.includes(rawQueryLower)) {
    score += 2.5;
  }

  return score;
}

export async function composeGroundedQueryResponse(
  store: WorkspaceStoreData,
  request: QueryRequest,
): Promise<QueryResponse> {
  const courseLectures = store.lectures.filter((l) => l.courseId === request.courseId);
  const crossLectureModes = new Set(["synthesis", "compare", "study_coach"]);
  const scopedLectures =
    request.lectureId && !crossLectureModes.has(request.mode)
      ? courseLectures.filter((l) => l.id === request.lectureId)
      : courseLectures;

  const activeLectures = scopedLectures.length > 0 ? scopedLectures : courseLectures;
  const queryTokens = tokenize(request.question);
  const rawLower = request.question.trim().toLowerCase();
  const targetMs = parseQueryTimestampMs(request.question);

  const courseConcepts = store.concepts[request.courseId] ?? [];
  const courseEdges = store.conceptEdges[request.courseId] ?? [];

  // 1. Study Coach mode uses private mastery + prerequisite graph + lecture evidence
  if (request.mode === "study_coach") {
    const masteryList = courseConcepts
      .map((concept) => ({
        concept,
        state: store.mastery[concept.id] ?? {
          conceptId: concept.id,
          label: concept.label,
          mastery: concept.mastery ?? 0.5,
          confidence: 0.5,
          lastReviewedAt: null,
          dueAt: null,
          prerequisiteGapIds: [],
          commonErrors: [],
        },
      }))
      .sort((a, b) => a.state.mastery - b.state.mastery);

    if (masteryList.length === 0) {
      return {
        answer:
          "No concepts have been extracted for this course yet. Upload or record a lecture and run processing to build your mastery study plan.",
        confidence: 0.5,
        limitations: ["Course concept graph is currently empty."],
        citations: [],
        relatedConceptIds: [],
        clipIds: [],
        followUps: ["Process a lecture to populate concepts and flashcards."],
      };
    }

    const weakest = masteryList.slice(0, 3);
    const prereqWarnings: string[] = [];
    for (const item of weakest) {
      const incoming = courseEdges.filter(
        (e) => e.targetConceptId === item.concept.id && e.kind === "PREREQUISITE_OF",
      );
      for (const edge of incoming) {
        const prereq = courseConcepts.find((c) => c.id === edge.sourceConceptId);
        const prereqScore = prereq ? (store.mastery[prereq.id]?.mastery ?? prereq.mastery ?? 0.5) : 1;
        if (prereq && prereqScore < 0.7) {
          prereqWarnings.push(
            `Review prerequisite "${prereq.label}" (${Math.round(prereqScore * 100)}% mastery) before tackling "${item.concept.label}".`,
          );
        }
      }
    }

    const citations: EvidenceReference[] = weakest
      .flatMap((w) => w.concept.evidence)
      .slice(0, 4);

    const matchingClips = activeLectures
      .flatMap((l) => store.clips[l.id] ?? [])
      .filter((clip) => weakest.some((w) => clip.conceptIds.includes(w.concept.id)))
      .map((c) => c.id);

    const priorityLines = weakest.map(
      ({ concept, state }, index) =>
        `${index + 1}. ${concept.label} (${Math.round(state.mastery * 100)}% mastery): ${concept.description}`,
    );

    const answer = [
      `Recommended study order for this course based on your current mastery profile:`,
      ...priorityLines,
      ...(prereqWarnings.length > 0 ? [`Prerequisite alert: ${prereqWarnings.join(" ")}`] : []),
    ].join("\n\n");

    return {
      answer,
      confidence: 0.9,
      limitations: [
        "Personalization orders topics by your private review history and course prerequisites; it never alters source facts or predicts guaranteed exam questions.",
      ],
      citations,
      relatedConceptIds: weakest.map((w) => w.concept.id),
      clipIds: matchingClips,
      followUps: weakest.slice(0, 2).map((w) => `Explain ${w.concept.label} using lecture evidence.`),
    };
  }

  // 2. Reconstruction mode inspects obscured / uncertain regions explicitly
  if (request.mode === "reconstruction") {
    const reconSegments = activeLectures.flatMap((lecture) =>
      (store.transcripts[lecture.id] ?? [])
        .filter((seg) => seg.reconstruction !== null)
        .map((seg) => ({ lecture, seg, recon: seg.reconstruction! })),
    );

    if (reconSegments.length === 0) {
      return {
        answer:
          "No obscured or reconstructed intervals exist in the selected scope. Every indexed transcript segment has direct acoustic support without semantic reconstruction.",
        confidence: 0.96,
        limitations: [],
        citations: [],
        relatedConceptIds: [],
        clipIds: [],
        followUps: [
          "Show ASR terminology revisions made in the corrected layer.",
          "Summarize the main definitions from this lecture.",
        ],
      };
    }

    const chosen =
      targetMs !== null
        ? (reconSegments.find(
            (r) => targetMs >= r.seg.startMs - 30_000 && targetMs <= r.seg.endMs + 30_000,
          ) ?? reconSegments[0]!)
        : reconSegments[0]!;

    const { recon, seg, lecture } = chosen;
    const altText =
      recon.alternatives.length > 0
        ? `\n\nAlternative interpretations considered:\n• ${recon.alternatives.join("\n• ")}`
        : "";

    return {
      answer: `[${recon.kind} · ${Math.round(recon.confidence * 100)}% confidence · ${lecture.title} @ ${formatTimestamp(recon.startMs)}]\n\nRaw ASR evidence: "${seg.evidenceText}"\n\nInferred meaning (${recon.interpretationLevel}): ${recon.bestInterpretation ?? "Insufficient acoustic or contextual support to reconstruct."}${altText}`,
      confidence: recon.confidence,
      limitations: [
        "This interval is an explicit semantic reconstruction derived from surrounding lecture context and visual materials, not a verbatim quote of spoken audio.",
      ],
      citations: recon.evidence.length > 0 ? recon.evidence : seg.evidence,
      relatedConceptIds: courseConcepts
        .filter((c) =>
          tokenize(`${c.label} ${c.description}`).some((t) =>
            tokenize(recon.bestInterpretation ?? seg.correctedText).includes(t),
          ),
        )
        .map((c) => c.id)
        .slice(0, 3),
      clipIds: [],
      followUps: [
        `Inspect surrounding transcript around ${formatTimestamp(seg.startMs)}.`,
        "What concepts depend on this section?",
      ],
    };
  }

  // 3. Score segments, note blocks, and concepts for general grounded modes
  const scoredSegments: ScoredSegment[] = [];
  const scoredBlocks: ScoredBlock[] = [];
  const allClips: AudioClipManifest[] = [];

  for (const lecture of activeLectures) {
    const segments = store.transcripts[lecture.id] ?? [];
    for (const segment of segments) {
      if (segment.turnKind === "noise") continue;
      let score = scoreTokenOverlap(
        queryTokens,
        rawLower,
        `${segment.speakerLabel} ${segment.correctedText} ${segment.focusedText ?? ""}`,
      );
      if (targetMs !== null) {
        const dist =
          targetMs >= segment.startMs && targetMs <= segment.endMs
            ? 0
            : Math.min(Math.abs(targetMs - segment.startMs), Math.abs(targetMs - segment.endMs));
        if (dist <= 30_000) {
          score += 4 * (1 - dist / 35_000);
        }
      }
      if (segment.speakerRole === "professor" || segment.speakerRole === "likely_professor") {
        score *= 1.1;
      }
      if (score > 0) {
        scoredSegments.push({ segment, lectureTitle: lecture.title, score });
      }
    }

    const doc = store.notes[lecture.id];
    if (doc) {
      for (const block of doc.blocks) {
        if (block.type === "heading") continue;
        const score = scoreTokenOverlap(queryTokens, rawLower, noteBlockText(block));
        if (score > 0) {
          scoredBlocks.push({
            block,
            lectureId: lecture.id,
            lectureTitle: lecture.title,
            score: block.type === "definition" || block.type === "equation" ? score * 1.2 : score,
          });
        }
      }
    }

    allClips.push(...(store.clips[lecture.id] ?? []));
  }

  scoredSegments.sort((a, b) => b.score - a.score);
  scoredBlocks.sort((a, b) => b.score - a.score);

  const matchedConcepts = courseConcepts
    .map((concept) => ({
      concept,
      score: scoreTokenOverlap(queryTokens, rawLower, `${concept.label} ${concept.description}`),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const topSegments = scoredSegments.slice(0, 3);
  const topBlocks = scoredBlocks.slice(0, 3);

  if (topSegments.length === 0 && topBlocks.length === 0 && matchedConcepts.length === 0) {
    const fallbackTopics = activeLectures.flatMap((l) => l.topicLabels).slice(0, 5);
    return {
      answer: `No direct evidence in ${activeLectures.length === 1 ? `"${activeLectures[0]!.title}"` : "this course"} matched "${request.question}". Try searching for topics covered in the indexed transcript${fallbackTopics.length > 0 ? ` (${fallbackTopics.join(", ")})` : ""}.`,
      confidence: 0.2,
      limitations: [
        "No transcript segment, note block, or concept exceeded the lexical relevance threshold; refusing to guess from ungrounded prior knowledge.",
      ],
      citations: [],
      relatedConceptIds: [],
      clipIds: [],
      followUps: fallbackTopics.slice(0, 3).map((topic) => `Explain ${topic}`),
    };
  }

  const citations: EvidenceReference[] = [];
  const seenCitationKeys = new Set<string>();
  const pushCitation = (ref: EvidenceReference) => {
    const key = `${ref.sourceId}:${ref.startMs ?? ""}:${ref.label}`;
    if (!seenCitationKeys.has(key) && citations.length < 5) {
      seenCitationKeys.add(key);
      citations.push(ref);
    }
  };

  for (const { segment, lectureTitle } of topSegments) {
    pushCitation({
      id: `qcite-${segment.id}`,
      sourceType: "transcript",
      sourceId: segment.lectureId,
      label: `${lectureTitle} · ${segment.speakerLabel} @ ${formatTimestamp(segment.startMs)}`,
      startMs: segment.startMs,
      endMs: segment.endMs,
      quote: segment.correctedText.slice(0, 160),
    });
  }
  for (const { block } of topBlocks) {
    for (const c of block.citations) pushCitation(c);
  }

  const matchedClips = allClips
    .filter((clip) =>
      topSegments.some(
        ({ segment }) =>
          segment.lectureId === clip.lectureId &&
          segment.startMs < clip.endMs + 5_000 &&
          segment.endMs > clip.startMs - 5_000,
      ),
    )
    .map((clip) => clip.id);

  const limitations: string[] = [];
  const includesReconstruction =
    topSegments.some((s) => s.segment.reconstruction !== null) ||
    topBlocks.some((b) => b.block.type === "reconstruction");

  if (includesReconstruction) {
    limitations.push(
      "Part of the supporting evidence spans an obscured audio interval marked SEMANTIC_RECONSTRUCTION; inferred meaning is separated from verbatim quotes.",
    );
  }

  let answer: string;
  if (request.mode === "find_moment") {
    const momentLines = topSegments.map(
      ({ segment, lectureTitle }, idx) =>
        `${idx + 1}. [${formatTimestamp(segment.startMs)}–${formatTimestamp(segment.endMs)}] ${segment.speakerLabel} (${lectureTitle}): "${segment.correctedText}"`,
    );
    answer =
      momentLines.length > 0
        ? `Matching lecture moments:\n\n${momentLines.join("\n\n")}`
        : `Relevant note section:\n\n${topBlocks.map((b) => noteBlockText(b.block)).join("\n\n")}`;
  } else if (request.mode === "evidence") {
    const quoteLines = topSegments.map(({ segment, lectureTitle }) => {
      const revNote =
        segment.revisions.length > 0
          ? ` (ASR corrected: ${segment.revisions.map((r) => `"${r.originalText}" → "${r.revisedText}"`).join(", ")})`
          : "";
      return `• ${segment.speakerLabel} at ${formatTimestamp(segment.startMs)} (${lectureTitle}): "${segment.correctedText}"${revNote}`;
    });
    answer =
      quoteLines.length > 0
        ? `Direct transcript evidence:\n\n${quoteLines.join("\n\n")}`
        : topBlocks.map((b) => noteBlockText(b.block)).join("\n\n");
  } else {
    const parts: string[] = [];
    if (topBlocks.length > 0) {
      parts.push(
        topBlocks
          .slice(0, 2)
          .map(({ block }) => noteBlockText(block))
          .join("\n\n"),
      );
    }
    if (topSegments.length > 0) {
      const primary = topSegments[0]!;
      parts.push(
        `Supporting lecture statement (${primary.segment.speakerLabel} at ${formatTimestamp(primary.segment.startMs)}): "${primary.segment.focusedText ?? primary.segment.correctedText}"`,
      );
    }
    if (request.mode === "compare" && matchedConcepts.length >= 2) {
      parts.push(
        `Concept contrast: "${matchedConcepts[0]!.concept.label}" (${matchedConcepts[0]!.concept.description}) vs. "${matchedConcepts[1]!.concept.label}" (${matchedConcepts[1]!.concept.description}).`,
      );
    }
    const evidenceLines = [
      ...topSegments.map(
        ({ segment, lectureTitle }) =>
          `[Transcript ${lectureTitle} @ ${formatTimestamp(segment.startMs)}, ${segment.speakerLabel}${segment.reconstruction ? " (SEMANTIC_RECONSTRUCTION)" : ""}]: ${segment.correctedText}`,
      ),
      ...topBlocks.map(
        ({ block, lectureTitle }) => `[Note in ${lectureTitle}]: ${noteBlockText(block)}`,
      ),
      ...matchedConcepts.map(
        ({ concept }) => `[Concept ${concept.label}]: ${concept.description}`,
      ),
    ];
    const aiAnswer = await synthesizeGroundedAnswerWithAi({
      question: request.question,
      mode: request.mode,
      evidenceLines,
    });
    answer = aiAnswer ?? parts.join("\n\n");
  }

  const avgConfidence =
    topSegments.length > 0
      ? topSegments.reduce((sum, item) => sum + item.segment.confidence, 0) / topSegments.length
      : 0.85;

  const followUps = [
    ...(topSegments[0]
      ? [`Show verbatim evidence around ${formatTimestamp(topSegments[0].segment.startMs)}`]
      : []),
    ...matchedConcepts.slice(0, 2).map((c) => `How does ${c.concept.label} connect to prerequisites?`),
  ].slice(0, 3);

  return {
    answer,
    confidence: Math.round(Math.min(0.98, Math.max(0.45, avgConfidence)) * 100) / 100,
    limitations,
    citations,
    relatedConceptIds: matchedConcepts.map((c) => c.concept.id),
    clipIds: matchedClips,
    followUps,
  };
}

export function applyStudyReview(
  store: WorkspaceStoreData,
  review: StudyReviewRequest,
): { updatedMastery: MasteryState[]; event: StudyEventRecord } {
  const now = new Date();
  const nowIso = now.toISOString();

  const deltaByRating = {
    again: -0.14,
    hard: 0.04,
    good: 0.12,
    easy: 0.2,
  } as const;

  const intervalHoursByRating = {
    again: 0.25, // 15 minutes
    hard: 12,
    good: 48,
    easy: 120,
  } as const;

  const rawDelta = deltaByRating[review.rating];
  const effectiveDelta = rawDelta > 0 && review.usedHint ? rawDelta * 0.6 : rawDelta;
  const courseConcepts = store.concepts[review.courseId] ?? [];
  const courseEdges = store.conceptEdges[review.courseId] ?? [];

  const updatedMastery: MasteryState[] = [];

  for (const conceptId of review.conceptIds) {
    const concept = courseConcepts.find((c) => c.id === conceptId);
    const existing = store.mastery[conceptId] ?? {
      conceptId,
      label: concept?.label ?? conceptId,
      mastery: concept?.mastery ?? 0.45,
      confidence: 0.5,
      lastReviewedAt: null,
      dueAt: null,
      prerequisiteGapIds: [],
      commonErrors: [],
    };

    const nextMastery = Math.round(
      Math.max(0.05, Math.min(0.99, existing.mastery + effectiveDelta)) * 100,
    ) / 100;
    const nextConfidence = Math.round(
      Math.max(
        0.2,
        Math.min(0.99, existing.confidence + (review.rating === "again" ? -0.08 : 0.07)),
      ) * 100,
    ) / 100;

    const stabilityScale = 1 + nextMastery * 1.5;
    const dueMs =
      now.getTime() +
      intervalHoursByRating[review.rating] *
        (review.rating === "again" ? 1 : stabilityScale) *
        3_600_000;

    const updated: MasteryState = {
      ...existing,
      mastery: nextMastery,
      confidence: nextConfidence,
      lastReviewedAt: nowIso,
      dueAt: new Date(dueMs).toISOString(),
    };
    store.mastery[conceptId] = updated;
    if (concept) {
      concept.mastery = nextMastery;
    }
    updatedMastery.push(updated);
  }

  // Recompute prerequisite gaps across the course
  for (const concept of courseConcepts) {
    const state = store.mastery[concept.id];
    if (!state) continue;
    state.prerequisiteGapIds = courseEdges
      .filter((e) => e.targetConceptId === concept.id && e.kind === "PREREQUISITE_OF")
      .map((e) => e.sourceConceptId)
      .filter((prereqId) => (store.mastery[prereqId]?.mastery ?? 0.5) < 0.65);
  }

  const event: StudyEventRecord = {
    id: `se-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    courseId: review.courseId,
    lectureId: review.lectureId ?? null,
    conceptIds: review.conceptIds,
    itemType: review.itemType,
    itemId: review.itemId,
    rating: review.rating,
    usedHint: review.usedHint,
    occurredAt: nowIso,
  };
  store.studyEvents.unshift(event);
  if (store.studyEvents.length > 250) {
    store.studyEvents.length = 250;
  }

  return { updatedMastery, event };
}
