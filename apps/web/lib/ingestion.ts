import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import type {
  AudioClipManifest,
  Concept,
  ConceptEdge,
  EvidenceReference,
  Exercise,
  Flashcard,
  InkPage,
  NoteBlock,
  NoteDocument,
  Reconstruction,
  TranscriptRevision,
  TranscriptSegment,
  TurnKind,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import { defaultFocusedVisibility, inferProfessor } from "@note-kb/workflow";

import { getLectureMediaDir, mutateStore, readStore } from "./store/local-store";
import type { StoredLectureRecord, StoredSourceAsset } from "./store/seed-data";

function runProcess(
  command: string,
  args: string[],
  timeoutMs = 30_000,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function probeMediaDurationMs(filePath: string): Promise<number | null> {
  try {
    const { code, stdout } = await runProcess("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      filePath,
    ]);
    if (code !== 0) return null;
    const parsed = JSON.parse(stdout) as { format?: { duration?: string } };
    const seconds = Number(parsed.format?.duration);
    if (!Number.isFinite(seconds) || seconds <= 0) return null;
    return Math.round(seconds * 1000);
  } catch {
    return null;
  }
}

export async function detectSpeechIntervalsMs(
  filePath: string,
  totalDurationMs: number,
): Promise<Array<{ startMs: number; endMs: number }>> {
  try {
    const { stderr } = await runProcess("ffmpeg", [
      "-nostdin",
      "-i",
      filePath,
      "-af",
      "silencedetect=noise=-34dB:d=0.55",
      "-f",
      "null",
      "-",
    ]);
    const silenceStarts: number[] = [];
    const silenceEnds: number[] = [];
    for (const line of stderr.split(/\r?\n/)) {
      const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (startMatch?.[1]) {
        silenceStarts.push(Math.round(Number(startMatch[1]) * 1000));
      }
      const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (endMatch?.[1]) {
        silenceEnds.push(Math.round(Number(endMatch[1]) * 1000));
      }
    }

    const intervals: Array<{ startMs: number; endMs: number }> = [];
    let cursor = 0;
    for (let i = 0; i < silenceStarts.length; i += 1) {
      const sStart = silenceStarts[i]!;
      if (sStart - cursor >= 900) {
        intervals.push({ startMs: cursor, endMs: sStart });
      }
      cursor = silenceEnds[i] ?? sStart;
    }
    if (totalDurationMs - cursor >= 900) {
      intervals.push({ startMs: cursor, endMs: totalDurationMs });
    }
    if (intervals.length > 0) return intervals.slice(0, 60);
  } catch {
    // Fallback below if FFmpeg is unavailable
  }

  const chunkCount = Math.max(1, Math.min(8, Math.ceil(totalDurationMs / 20_000)));
  const step = Math.max(1000, Math.floor(totalDurationMs / chunkCount));
  return Array.from({ length: chunkCount }, (_, index) => ({
    startMs: index * step,
    endMs: index === chunkCount - 1 ? Math.max((index + 1) * step, totalDurationMs) : (index + 1) * step - 200,
  }));
}

export async function cutAudioClipOpus(params: {
  sourcePath: string;
  destinationPath: string;
  startMs: number;
  endMs: number;
}): Promise<boolean> {
  try {
    await mkdir(path.dirname(params.destinationPath), { recursive: true });
    const startSec = Math.max(0, params.startMs - 400) / 1000;
    const endSec = Math.max(startSec + 0.5, (params.endMs + 400) / 1000);
    const { code } = await runProcess("ffmpeg", [
      "-nostdin",
      "-y",
      "-ss",
      startSec.toFixed(3),
      "-to",
      endSec.toFixed(3),
      "-i",
      params.sourcePath,
      "-c:a",
      "libopus",
      "-b:a",
      "48k",
      params.destinationPath,
    ]);
    return code === 0 && existsSync(params.destinationPath);
  } catch {
    return false;
  }
}

type RawSegmentDraft = {
  speakerKey: string;
  speakerLabel: string;
  startMs: number;
  endMs: number;
  text: string;
  confidence: number;
  overlapped?: boolean;
};

function parseTimestampTokenMs(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if ([h, m, s].every(Number.isFinite)) {
      return Math.round((h * 3600 + m * 60 + s) * 1000);
    }
  }
  if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if ([m, s].every(Number.isFinite)) {
      return Math.round((m * 60 + s) * 1000);
    }
  }
  return null;
}

function extractSpeakerPrefix(line: string): { speakerLabel: string; body: string } {
  const speakerMatch = line.match(
    /^(?:\[([A-Za-z0-9 _.-]{2,32})\]|([A-Z][A-Za-z0-9 ._-]{1,28})):\s+(.+)$/,
  );
  if (speakerMatch) {
    const label = (speakerMatch[1] ?? speakerMatch[2] ?? "Professor").trim();
    return { speakerLabel: label, body: speakerMatch[3]!.trim() };
  }
  return { speakerLabel: "Professor", body: line.trim() };
}

export function parseStructuredTranscriptText(
  rawText: string,
  fallbackDurationMs?: number,
): RawSegmentDraft[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  // 1. WebVTT / SRT cue blocks
  if (normalized.includes("-->")) {
    const blocks = normalized
      .replace(/^WEBVTT[^\n]*\n+/i, "")
      .split(/\n\s*\n/);
    const drafts: RawSegmentDraft[] = [];
    for (const block of blocks) {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const cueIdx = lines.findIndex((line) => line.includes("-->"));
      if (cueIdx === -1) continue;
      const cueLine = lines[cueIdx]!;
      const [startToken, endToken] = cueLine.split("-->").map((part) => part.trim().split(/\s+/)[0] ?? "");
      const startMs = parseTimestampTokenMs(startToken ?? "");
      const endMs = parseTimestampTokenMs(endToken ?? "");
      const content = lines
        .slice(cueIdx + 1)
        .join(" ")
        .replace(/<[^>]+>/g, "")
        .trim();
      if (startMs === null || endMs === null || !content) continue;
      const { speakerLabel, body } = extractSpeakerPrefix(content);
      drafts.push({
        speakerKey: speakerLabel.toUpperCase().replace(/\s+/g, "_"),
        speakerLabel,
        startMs,
        endMs: Math.max(startMs + 500, endMs),
        text: body,
        confidence: /\[(inaudible|obscured|crosstalk|\?\?\?)\]/i.test(body) ? 0.58 : 0.95,
        overlapped: /\[(inaudible|obscured|crosstalk)\]/i.test(body),
      });
    }
    if (drafts.length > 0) return drafts;
  }

  // 2. Timestamped lines like "[02:15] Professor: ..." or "02:15 - ..."
  const lines = normalized.split("\n").map((l) => l.trim()).filter(Boolean);
  const timestamped: Array<{ startMs: number; speakerLabel: string; body: string }> = [];
  for (const line of lines) {
    const match = line.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\]?\s*[-–—]?\s*(.+)$/);
    if (match?.[1] && match[2]) {
      const ms = parseTimestampTokenMs(match[1]);
      if (ms !== null) {
        const { speakerLabel, body } = extractSpeakerPrefix(match[2]);
        timestamped.push({ startMs: ms, speakerLabel, body });
      }
    }
  }
  if (timestamped.length > 0) {
    return timestamped.map((entry, idx) => {
      const nextStart = timestamped[idx + 1]?.startMs;
      const estimatedMs = Math.max(4_000, Math.round((entry.body.split(/\s+/).length / 2.5) * 1000));
      const endMs = nextStart && nextStart > entry.startMs ? nextStart - 100 : entry.startMs + estimatedMs;
      return {
        speakerKey: entry.speakerLabel.toUpperCase().replace(/\s+/g, "_"),
        speakerLabel: entry.speakerLabel,
        startMs: entry.startMs,
        endMs,
        text: entry.body,
        confidence: /\[(inaudible|obscured|crosstalk|\?\?\?)\]/i.test(entry.body) ? 0.58 : 0.94,
        overlapped: /\[(inaudible|obscured|crosstalk)\]/i.test(entry.body),
      };
    });
  }

  // 3. Plain paragraphs / sentences distributed across lecture duration
  const paragraphs = normalized
    .split(/\n{2,}|\n(?=(?:Professor|Instructor|Student|Speaker)[^:\n]{0,20}:)/i)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= 360) {
      chunks.push(para);
    } else {
      const sentences = para.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [para];
      let acc = "";
      for (const sentence of sentences) {
        if ((acc + " " + sentence).trim().length > 320 && acc) {
          chunks.push(acc.trim());
          acc = sentence;
        } else {
          acc = `${acc} ${sentence}`.trim();
        }
      }
      if (acc.trim()) chunks.push(acc.trim());
    }
  }

  const totalWords = chunks.reduce((sum, c) => sum + c.split(/\s+/).length, 0);
  const totalMs =
    fallbackDurationMs && fallbackDurationMs > 2_000
      ? fallbackDurationMs
      : Math.max(15_000, Math.round((totalWords / 2.4) * 1000));

  let cursorMs = 0;
  return chunks.map((chunk, idx) => {
    const { speakerLabel, body } = extractSpeakerPrefix(chunk);
    const wordShare = Math.max(1, body.split(/\s+/).length) / Math.max(1, totalWords);
    const spanMs = Math.max(3_000, Math.round(totalMs * wordShare));
    const startMs = cursorMs;
    const endMs = idx === chunks.length - 1 ? Math.max(startMs + 2_000, totalMs) : startMs + spanMs - 150;
    cursorMs = endMs + 150;
    return {
      speakerKey: speakerLabel.toUpperCase().replace(/\s+/g, "_"),
      speakerLabel,
      startMs,
      endMs,
      text: body,
      confidence: /\[(inaudible|obscured|crosstalk|\?\?\?)\]/i.test(body) ? 0.58 : 0.93,
      overlapped: /\[(inaudible|obscured|crosstalk)\]/i.test(body),
    };
  });
}

async function tryOpenAiWhisperTranscription(
  audioAsset: StoredSourceAsset,
): Promise<RawSegmentDraft[] | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !audioAsset.localFilePath || !existsSync(audioAsset.localFilePath)) {
    return null;
  }
  try {
    const bytes = await readFile(audioAsset.localFilePath);
    const form = new FormData();
    form.append(
      "file",
      new Blob([bytes], { type: audioAsset.mimeType || "audio/webm" }),
      audioAsset.fileName,
    );
    form.append("model", "whisper-1");
    form.append("response_format", "verbose_json");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      segments?: Array<{ start: number; end: number; text: string; avg_logprob?: number }>;
      text?: string;
    };
    if (payload.segments && payload.segments.length > 0) {
      return payload.segments
        .filter((seg) => seg.text.trim().length > 0)
        .map((seg) => ({
          speakerKey: "SPEAKER_1",
          speakerLabel: "Instructor",
          startMs: Math.max(0, Math.round(seg.start * 1000)),
          endMs: Math.max(Math.round(seg.start * 1000) + 500, Math.round(seg.end * 1000)),
          text: seg.text.trim(),
          confidence:
            typeof seg.avg_logprob === "number"
              ? Math.max(0.35, Math.min(0.99, Math.exp(seg.avg_logprob)))
              : 0.9,
        }));
    }
    if (payload.text?.trim()) {
      return parseStructuredTranscriptText(payload.text);
    }
    return null;
  } catch {
    return null;
  }
}

function classifyTurnKind(
  text: string,
  isProfessor: boolean,
): TurnKind {
  const lowered = text.trim().toLowerCase();
  if (!lowered) return "noise";
  if (
    /\b(due date|office hours|canvas|midterm logistics|grading rubric posted|attendance)\b/.test(
      lowered,
    )
  ) {
    return "administrative_exchange";
  }
  if (
    !isProfessor &&
    /\b(did you finish|sit here|borrow a charger|weekend|lunch)\b/.test(lowered)
  ) {
    return "side_conversation";
  }
  if (!isProfessor && lowered.endsWith("?")) {
    return /\b(clarify|mean by|repeat|slide)\b/.test(lowered)
      ? "clarification_request"
      : "relevant_question";
  }
  if (isProfessor) return "professor_speech";
  return lowered.endsWith("?") ? "relevant_question" : "student_answer";
}

function applyLightRevision(
  lectureId: string,
  segmentId: string,
  evidenceText: string,
  startMs: number,
  endMs: number,
): { correctedText: string; revisions: TranscriptRevision[] } {
  let corrected = evidenceText.replace(/\s+/g, " ").trim();
  const revisions: TranscriptRevision[] = [];

  const terminologyFixes: Array<[RegExp, string]> = [
    [/\bTL;R\b/g, "TL;DR"],
    [/\bPT-4\b/g, "GPT-4"],
    [/\blipschitz\b/g, "Lipschitz"],
    [/\bjacobian\b/g, "Jacobian"],
    [/\bhessian\b/g, "Hessian"],
    [/\bmarkov\b/g, "Markov"],
    [/\bbayesian\b/g, "Bayesian"],
  ];

  for (const [pattern, replacement] of terminologyFixes) {
    const match = corrected.match(pattern);
    if (match?.[0] && match[0] !== replacement) {
      corrected = corrected.replace(pattern, replacement);
      revisions.push({
        id: `rev-${segmentId}-${revisions.length + 1}`,
        segmentId,
        originalText: match[0],
        revisedText: replacement,
        reason: "terminology",
        confidence: 0.94,
        evidence: [
          {
            id: `rev-ev-${segmentId}-${revisions.length + 1}`,
            sourceType: "transcript",
            sourceId: lectureId,
            label: `Terminology normalization · ${formatTimestamp(startMs)}`,
            startMs,
            endMs,
          },
        ],
      });
    }
  }

  if (/^[a-z]/.test(corrected)) {
    const capitalized = corrected.charAt(0).toUpperCase() + corrected.slice(1);
    revisions.push({
      id: `rev-${segmentId}-cap`,
      segmentId,
      originalText: corrected.slice(0, 12),
      revisedText: capitalized.slice(0, 12),
      reason: "punctuation",
      confidence: 0.97,
      evidence: [
        {
          id: `rev-ev-${segmentId}-cap`,
          sourceType: "transcript",
          sourceId: lectureId,
          label: `Sentence capitalization · ${formatTimestamp(startMs)}`,
          startMs,
          endMs,
        },
      ],
    });
    corrected = capitalized;
  }

  return { correctedText: corrected, revisions };
}

function buildReconstructionIfObscured(params: {
  lectureId: string;
  segmentId: string;
  text: string;
  prevText?: string | undefined;
  nextText?: string | undefined;
  startMs: number;
  endMs: number;
  confidence: number;
}): Reconstruction | null {
  const hasObscuredMarker = /\[(inaudible|obscured|crosstalk|\?\?\?)\]/i.test(params.text);
  if (!hasObscuredMarker && params.confidence >= 0.68) {
    return null;
  }

  const contextClues = [params.prevText, params.nextText]
    .filter((item): item is string => Boolean(item && item.trim()))
    .join(" ");

  if (contextClues.length > 25) {
    return {
      id: `recon-${params.segmentId}`,
      segmentId: params.segmentId,
      kind: "SEMANTIC_RECONSTRUCTION",
      startMs: params.startMs,
      endMs: params.endMs,
      bestInterpretation: `Surrounding context indicates the speaker is connecting this point to: "${contextClues.slice(0, 180)}${contextClues.length > 180 ? "…" : ""}". Exact obscured words are not claimed as verbatim speech.`,
      interpretationLevel: "meaning",
      alternatives: [
        "Acoustic overlap prevented verbatim word recovery; verify against lecture slides or handwritten ink at this timestamp.",
      ],
      confidence: 0.71,
      evidence: [
        {
          id: `recon-ev-${params.segmentId}`,
          sourceType: "transcript",
          sourceId: params.lectureId,
          label: `Obscured audio region · ${formatTimestamp(params.startMs)}`,
          startMs: params.startMs,
          endMs: params.endMs,
        },
      ],
    };
  }

  return {
    id: `recon-${params.segmentId}`,
    segmentId: params.segmentId,
    kind: "UNRECOVERABLE",
    startMs: params.startMs,
    endMs: params.endMs,
    bestInterpretation: null,
    interpretationLevel: "unknown",
    alternatives: [],
    confidence: 0.25,
    evidence: [
      {
        id: `recon-ev-${params.segmentId}`,
        sourceType: "transcript",
        sourceId: params.lectureId,
        label: `Unrecoverable interval · ${formatTimestamp(params.startMs)}`,
        startMs: params.startMs,
        endMs: params.endMs,
      },
    ],
  };
}

const STOPWORDS = new Set([
  "about", "above", "after", "again", "against", "all", "also", "always", "among",
  "because", "been", "before", "being", "between", "both", "could", "does", "doing",
  "during", "each", "either", "every", "example", "first", "from", "further", "going",
  "have", "having", "here", "into", "itself", "just", "know", "lecture", "like", "make",
  "many", "might", "more", "most", "much", "must", "need", "only", "other", "over",
  "really", "right", "same", "should", "since", "some", "such", "take", "than", "that",
  "their", "them", "then", "there", "these", "they", "thing", "think", "this", "those",
  "through", "today", "under", "until", "using", "very", "want", "well", "were", "what",
  "when", "where", "which", "while", "with", "within", "without", "would", "your",
]);

function extractKeyConcepts(
  courseId: string,
  lectureId: string,
  segments: TranscriptSegment[],
): { concepts: Concept[]; edges: ConceptEdge[]; topicLabels: string[] } {
  const instructional = segments.filter((s) => !s.collapsedInFocusedView);
  const termScores = new Map<string, { label: string; count: number; firstSeg: TranscriptSegment; definitionSentence?: string }>();

  for (const seg of instructional) {
    const text = seg.correctedText;
    // Detect explicit definitions: "X is/means/refers to ..."
    const defMatch = text.match(/\b([A-Z][A-Za-z0-9-]{2,}(?:\s+[A-Za-z0-9-]{3,}){0,2})\s+(?:is defined as|refers to|means|is a|are a)\s+([^.?!]{15,180})/);
    if (defMatch?.[1] && defMatch[2]) {
      const key = defMatch[1].toLowerCase();
      if (!STOPWORDS.has(key)) {
        const prev = termScores.get(key);
        termScores.set(key, {
          label: defMatch[1],
          count: (prev?.count ?? 0) + 4,
          firstSeg: prev?.firstSeg ?? seg,
          definitionSentence: `${defMatch[1]} ${text.slice(text.indexOf(defMatch[1]) + defMatch[1].length).split(/[.?!]/)[0] ?? ""}`.trim(),
        });
      }
    }

    // Extract multi-word technical phrases & significant domain nouns
    const words = text
      .replace(/[^A-Za-z0-9-\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w.toLowerCase()));

    for (let i = 0; i < words.length; i += 1) {
      const w1 = words[i]!;
      const k1 = w1.toLowerCase();
      const existing = termScores.get(k1);
      termScores.set(k1, {
        label: existing?.label ?? (w1[0]!.toUpperCase() + w1.slice(1)),
        count: (existing?.count ?? 0) + 1,
        firstSeg: existing?.firstSeg ?? seg,
        ...(existing?.definitionSentence ? { definitionSentence: existing.definitionSentence } : {}),
      });
    }
  }

  const ranked = [...termScores.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6);

  const concepts: Concept[] = ranked.map(([key, info], index) => ({
    id: `concept-${lectureId.slice(0, 8)}-${key.replace(/[^a-z0-9]+/g, "-")}-${index}`,
    courseId,
    label: info.label,
    kind: info.definitionSentence ? "definition" : index === 0 ? "learning_objective" : "concept",
    description:
      info.definitionSentence ??
      info.firstSeg.focusedText ??
      info.firstSeg.correctedText.slice(0, 180),
    mastery: 0.45,
    evidence: [
      {
        id: `cev-${info.firstSeg.id}`,
        sourceType: "transcript",
        sourceId: lectureId,
        label: `${info.firstSeg.speakerLabel} · ${formatTimestamp(info.firstSeg.startMs)}`,
        startMs: info.firstSeg.startMs,
        endMs: info.firstSeg.endMs,
      },
    ],
  }));

  const edges: ConceptEdge[] = [];
  for (let i = 0; i + 1 < concepts.length; i += 1) {
    edges.push({
      id: `edge-${concepts[i]!.id}-${concepts[i + 1]!.id}`,
      sourceConceptId: concepts[i]!.id,
      targetConceptId: concepts[i + 1]!.id,
      kind: i === 0 ? "PREREQUISITE_OF" : "PART_OF",
      confidence: 0.82,
      evidence: [],
    });
  }

  return {
    concepts,
    edges,
    topicLabels: ranked.slice(0, 4).map(([, info]) => info.label.toLowerCase()),
  };
}

function buildSynthesizedArtifacts(params: {
  courseId: string;
  lecture: StoredLectureRecord;
  segments: TranscriptSegment[];
  clips: AudioClipManifest[];
  concepts: Concept[];
  inkPages: InkPage[];
}): { notes: NoteDocument; flashcards: Flashcard[] } {
  const { lecture, segments, clips, concepts, inkPages } = params;
  const visible = segments.filter((s) => !s.collapsedInFocusedView);
  const blocks: NoteBlock[] = [];

  const citeSeg = (seg: TranscriptSegment): EvidenceReference => ({
    id: `cite-${seg.id}`,
    sourceType: "transcript",
    sourceId: lecture.id,
    label: `${seg.speakerLabel} · ${formatTimestamp(seg.startMs)}`,
    startMs: seg.startMs,
    endMs: seg.endMs,
  });

  blocks.push({
    id: `nb-${lecture.id}-h1`,
    type: "heading",
    level: 2,
    text: "1. Core Concepts & Definitions",
    citations: [],
  });

  for (const concept of concepts.slice(0, 3)) {
    blocks.push({
      id: `nb-${lecture.id}-def-${concept.id}`,
      type: "definition",
      term: concept.label,
      definition: concept.description,
      citations: concept.evidence,
    });
  }

  // Detect any inline or display LaTeX equations in the transcript
  for (const seg of visible) {
    const eqMatch = seg.correctedText.match(/\$\$([^$]+)\$\$|\$([^$\n]{3,80})\$/);
    const latex = (eqMatch?.[1] ?? eqMatch?.[2])?.trim();
    if (latex) {
      blocks.push({
        id: `nb-${lecture.id}-eq-${seg.id}`,
        type: "equation",
        latex,
        explanation: seg.focusedText ?? seg.correctedText,
        citations: [citeSeg(seg)],
      });
    }
  }

  blocks.push({
    id: `nb-${lecture.id}-h2`,
    type: "heading",
    level: 2,
    text: "2. Lecture Walkthrough & Evidence",
    citations: [],
  });

  for (const seg of visible.slice(0, 6)) {
    const lowered = seg.correctedText.toLowerCase();
    if (seg.reconstruction) {
      blocks.push({
        id: `nb-${lecture.id}-recon-${seg.id}`,
        type: "reconstruction",
        body:
          seg.reconstruction.bestInterpretation ??
          "Audio interval was obscured; verify meaning against accompanying visual or handwritten notes.",
        confidence: seg.reconstruction.confidence,
        citations: seg.reconstruction.evidence,
      });
      if (/\b(remember|exam|midterm|final|crucial|key takeaway)\b/.test(lowered)) {
        blocks.push({
          id: `nb-${lecture.id}-cue-${seg.id}`,
          type: "examCue",
          body: `${seg.focusedText ?? seg.correctedText} (Note: includes an obscured audio interval; verify exact wording against reconstruction.)`,
          explicit: true,
          citations: [citeSeg(seg)],
        });
      }
      continue;
    }

    if (/\b(remember|exam|midterm|final|crucial|key takeaway)\b/.test(lowered)) {
      blocks.push({
        id: `nb-${lecture.id}-cue-${seg.id}`,
        type: "examCue",
        body: seg.focusedText ?? seg.correctedText,
        explicit: true,
        citations: [citeSeg(seg)],
      });
    } else if (/\b(careful|mistake|misconception|warning|pitfall|do not|avoid)\b/.test(lowered)) {
      blocks.push({
        id: `nb-${lecture.id}-warn-${seg.id}`,
        type: "warning",
        title: "Key caveat",
        body: seg.focusedText ?? seg.correctedText,
        citations: [citeSeg(seg)],
      });
    } else {
      blocks.push({
        id: `nb-${lecture.id}-exp-${seg.id}`,
        type: "explanation",
        title: `Segment at ${formatTimestamp(seg.startMs)}`,
        text: seg.focusedText ?? seg.correctedText,
        citations: [citeSeg(seg)],
      });
    }
  }

  if (visible[0]) {
    blocks.push({
      id: `nb-${lecture.id}-tx-0`,
      type: "transcriptExcerpt",
      speaker: visible[0].speakerLabel,
      startMs: visible[0].startMs,
      text: visible[0].correctedText,
      citations: [citeSeg(visible[0])],
    });
  }

  if (clips[0]) {
    blocks.push({
      id: `nb-${lecture.id}-clip-0`,
      type: "audioClip",
      clipId: clips[0].id,
      caption: clips[0].title,
      citations: clips[0].evidence,
    });
  }

  const strokeCount = inkPages.reduce((sum, page) => sum + page.strokes.length, 0);
  if (strokeCount > 0) {
    const timedStrokes = inkPages
      .flatMap((p) => p.strokes)
      .filter((s) => typeof s.lectureTimestampMs === "number");
    blocks.push({
      id: `nb-${lecture.id}-ink-summary`,
      type: "explanation",
      title: "Linked handwritten notebook annotations",
      text: `This lecture has ${strokeCount} stylus stroke(s) across ${inkPages.length} notebook page(s)${timedStrokes.length > 0 ? `, including ${timedStrokes.length} time-anchored stroke(s) recorded live` : ""}. Switch to Split View or Ink Notebook to inspect stroke timestamps.`,
      citations: [],
    });
  }

  const exercises: Exercise[] = concepts.slice(0, 2).map((concept, idx) => ({
    id: `ex-${lecture.id}-${idx + 1}`,
    conceptIds: [concept.id],
    kind: idx === 0 ? "explanation" : "recall",
    difficulty: idx === 0 ? 3 : 2,
    prompt: `Explain the role of ${concept.label} as introduced in "${lecture.title}" and cite where it was discussed.`,
    hints: [
      `Review the segment around ${concept.evidence[0]?.startMs !== undefined ? formatTimestamp(concept.evidence[0].startMs) : "the opening section"}.`,
    ],
    answer: concept.description,
    validation: { method: "human", status: "passed" },
    evidence: concept.evidence,
  }));

  const flashcards: Flashcard[] = concepts.slice(0, 4).map((concept, idx) => ({
    id: `fc-${lecture.id}-${idx + 1}`,
    courseId: params.courseId,
    lectureId: lecture.id,
    conceptId: concept.id,
    kind: concept.kind === "definition" ? "atomic" : "explanation",
    front: `How did "${lecture.title}" define or frame ${concept.label}?`,
    back: concept.description,
    citations: concept.evidence,
  }));

  const overview =
    visible.length > 0
      ? visible
          .slice(0, 3)
          .map((s) => s.focusedText ?? s.correctedText)
          .join(" ")
          .slice(0, 420)
      : "Processed lecture workspace ready for annotations and review.";

  const notes: NoteDocument = {
    id: `notes-${lecture.id}`,
    lectureId: lecture.id,
    title: lecture.title,
    theme: "academic",
    learningObjectives: concepts.slice(0, 3).map((c) => `Understand and apply ${c.label}.`),
    overview,
    blocks,
    glossary: concepts.slice(0, 4).map((c) => ({
      term: c.label,
      definition: c.description,
      conceptId: c.id,
    })),
    exercises,
    summary: visible.slice(0, 4).map((s) => (s.focusedText ?? s.correctedText).slice(0, 180)),
    prerequisites: [],
    followUpTopics: concepts.slice(3).map((c) => c.label),
    version: 1,
  };

  return { notes, flashcards };
}

export async function processLocalLecture(lectureId: string): Promise<{
  status: "ready" | "failed";
  segmentCount: number;
  clipCount: number;
  conceptCount: number;
  error?: string;
}> {
  const storeSnapshot = await readStore();
  const lecture = storeSnapshot.lectures.find((item) => item.id === lectureId);
  if (!lecture) {
    throw new Error("Lecture not found");
  }

  await mutateStore((draft) => {
    const target = draft.lectures.find((item) => item.id === lectureId);
    if (target) {
      target.status = "processing";
      target.processingProgress = 0.2;
      target.processingStage = "transcribe";
      target.processingError = null;
      target.updatedAt = new Date().toISOString();
    }
  });

  try {
    const audioAsset = [...lecture.sourceAssets]
      .reverse()
      .find((asset) => asset.kind === "audio" || asset.kind === "video");
    const transcriptAsset = [...lecture.sourceAssets]
      .reverse()
      .find((asset) => asset.kind === "transcript" || asset.kind === "document");

    let probedDurationMs: number | null = null;
    if (audioAsset?.localFilePath && existsSync(audioAsset.localFilePath)) {
      probedDurationMs = await probeMediaDurationMs(audioAsset.localFilePath);
    }

    let rawText = lecture.rawTranscriptInput?.trim() ?? "";
    if (!rawText && transcriptAsset?.localFilePath && existsSync(transcriptAsset.localFilePath)) {
      rawText = (await readFile(transcriptAsset.localFilePath, "utf8")).trim();
    }

    let drafts: RawSegmentDraft[] = [];
    if (rawText) {
      drafts = parseStructuredTranscriptText(rawText, probedDurationMs ?? lecture.durationMs);
    } else if (audioAsset) {
      const apiTranscribed = await tryOpenAiWhisperTranscription(audioAsset);
      if (apiTranscribed && apiTranscribed.length > 0) {
        drafts = apiTranscribed;
      } else {
        const effectiveDuration = probedDurationMs ?? Math.max(lecture.durationMs, 15_000);
        const intervals =
          audioAsset.localFilePath && existsSync(audioAsset.localFilePath)
            ? await detectSpeechIntervalsMs(audioAsset.localFilePath, effectiveDuration)
            : [{ startMs: 0, endMs: effectiveDuration }];

        const inkStrokes = (storeSnapshot.inkPages[lectureId] ?? []).flatMap((p) => p.strokes);
        drafts = intervals.map((interval, index) => {
          const nearbyStrokes = inkStrokes.filter(
            (s) =>
              typeof s.lectureTimestampMs === "number" &&
              s.lectureTimestampMs >= interval.startMs - 2_000 &&
              s.lectureTimestampMs <= interval.endMs + 2_000,
          );
          const inkNote =
            nearbyStrokes.length > 0
              ? ` (${nearbyStrokes.length} handwritten stroke(s) anchored in this window.)`
              : "";
          return {
            speakerKey: "SPEAKER_1",
            speakerLabel: "Recorded Speaker",
            startMs: interval.startMs,
            endMs: interval.endMs,
            text: `[Acoustic speech segment ${index + 1} detected ${formatTimestamp(interval.startMs)}–${formatTimestamp(interval.endMs)}. Attach a .vtt/.srt/.txt transcript or set OPENAI_API_KEY for verbatim ASR.]${inkNote}`,
            confidence: 0.72,
          };
        });
      }
    } else if ((storeSnapshot.transcripts[lectureId] ?? []).length > 0) {
      // Re-processing an already populated lecture
      const existing = storeSnapshot.transcripts[lectureId]!;
      drafts = existing.map((seg) => ({
        speakerKey: seg.speakerId,
        speakerLabel: seg.speakerLabel,
        startMs: seg.startMs,
        endMs: seg.endMs,
        text: seg.evidenceText,
        confidence: seg.confidence,
        overlapped: seg.overlapped,
      }));
    } else {
      throw new Error(
        "Attach an audio recording or upload/paste lecture transcript text before processing.",
      );
    }

    const totalSpeakingMs = drafts.reduce(
      (sum, d) => sum + Math.max(1, d.endMs - d.startMs),
      0,
    );
    const totalDurationMs = Math.max(
      probedDurationMs ?? 0,
      drafts.at(-1)?.endMs ?? 1_000,
      1_000,
    );

    const bySpeaker = new Map<string, RawSegmentDraft[]>();
    for (const draft of drafts) {
      const list = bySpeaker.get(draft.speakerKey) ?? [];
      list.push(draft);
      bySpeaker.set(draft.speakerKey, list);
    }

    const professorResult = inferProfessor(
      [...bySpeaker.entries()].map(([speakerId, turns]) => {
        const speakMs = turns.reduce((s, t) => s + (t.endMs - t.startMs), 0);
        const firstMs = Math.min(...turns.map((t) => t.startMs));
        const lastMs = Math.max(...turns.map((t) => t.endMs));
        const combined = turns.map((t) => t.text).join(" ").toLowerCase();
        const instructionalHits = [
          "because",
          "therefore",
          "definition",
          "means",
          "example",
          "consider",
          "notice",
        ].filter((word) => combined.includes(word)).length;
        return {
          speakerId,
          speakingShare: speakMs / Math.max(1, totalSpeakingMs),
          averageTurnDurationScore: Math.min(1, speakMs / Math.max(1, turns.length * 15_000)),
          temporalCoverage: Math.min(1, (lastMs - firstMs) / Math.max(1, totalDurationMs)),
          instructionalLanguage: Math.min(1, 0.4 + instructionalHits * 0.12),
          responseToQuestionPattern: 0.5,
          courseTerminologyDensity: 0.6,
          historicalVoiceSimilarity: 0,
        };
      }),
    );

    const profKey = professorResult?.speakerId ?? drafts[0]?.speakerKey ?? "SPEAKER_1";

    const segments: TranscriptSegment[] = drafts.map((draft, index) => {
      const segId = `${lectureId}-seg-${index + 1}`;
      const isProfessor = draft.speakerKey === profKey;
      const turnKind = classifyTurnKind(draft.text, isProfessor);
      const collapsed = !defaultFocusedVisibility(turnKind);
      const { correctedText, revisions } = applyLightRevision(
        lectureId,
        segId,
        draft.text,
        draft.startMs,
        draft.endMs,
      );
      const reconstruction = buildReconstructionIfObscured({
        lectureId,
        segmentId: segId,
        text: draft.text,
        prevText: drafts[index - 1]?.text,
        nextText: drafts[index + 1]?.text,
        startMs: draft.startMs,
        endMs: draft.endMs,
        confidence: draft.confidence,
      });

      return {
        id: segId,
        lectureId,
        speakerId: `speaker-${draft.speakerKey.toLowerCase()}`,
        speakerLabel: draft.speakerLabel || (isProfessor ? "Professor" : "Student"),
        speakerRole: isProfessor
          ? (professorResult?.role ?? "professor")
          : draft.speakerLabel.toLowerCase().includes("student")
            ? "student"
            : "unknown",
        turnKind,
        startMs: draft.startMs,
        endMs: draft.endMs,
        evidenceText: draft.text,
        correctedText,
        focusedText: collapsed ? null : correctedText,
        confidence: draft.confidence,
        speakerConfidence: isProfessor ? (professorResult?.score ?? 0.9) : 0.82,
        overlapped: Boolean(draft.overlapped),
        collapsedInFocusedView: collapsed,
        revisions,
        reconstruction,
        evidence: [
          {
            id: `ev-${segId}`,
            sourceType: "transcript",
            sourceId: lectureId,
            label: `${draft.speakerLabel} · ${formatTimestamp(draft.startMs)}`,
            startMs: draft.startMs,
            endMs: draft.endMs,
          },
        ],
      };
    });

    // Cut up to 3 real audio clips if local audio exists
    const clips: AudioClipManifest[] = [];
    const clipCandidates = segments
      .filter((s) => s.turnKind === "professor_speech" || s.turnKind === "relevant_question")
      .slice(0, 3);

    for (let i = 0; i < clipCandidates.length; i += 1) {
      const seg = clipCandidates[i]!;
      const clipId = `clip-${lectureId.slice(0, 8)}-${i + 1}`;
      let cloudUrl: string | null = lecture.audioUrl ?? audioAsset?.publicUrl ?? null;

      if (audioAsset?.localFilePath && existsSync(audioAsset.localFilePath)) {
        const clipDest = path.join(getLectureMediaDir(lectureId), "clips", `${clipId}.opus`);
        const ok = await cutAudioClipOpus({
          sourcePath: audioAsset.localFilePath,
          destinationPath: clipDest,
          startMs: seg.startMs,
          endMs: seg.endMs,
        });
        if (ok) {
          cloudUrl = `/api/v1/lectures/${lectureId}/audio?clipId=${clipId}`;
        }
      }

      if (cloudUrl) {
        const digest = createHash("sha256").update(`${clipId}:${seg.startMs}:${seg.endMs}`).digest("hex").slice(0, 16);
        clips.push({
          id: clipId,
          lectureId,
          title: seg.correctedText.slice(0, 72) + (seg.correctedText.length > 72 ? "…" : ""),
          startMs: seg.startMs,
          endMs: seg.endMs,
          speakerId: seg.speakerId,
          transcript: seg.correctedText,
          localObjectKey: null,
          cloudUrl,
          checksum: `sha256:${digest}`,
          conceptIds: [],
          evidence: seg.evidence,
        });
      }
    }

    const { concepts, edges, topicLabels } = extractKeyConcepts(
      lecture.courseId,
      lectureId,
      segments,
    );

    const inkPages = storeSnapshot.inkPages[lectureId] ?? [];
    const { notes, flashcards } = buildSynthesizedArtifacts({
      courseId: lecture.courseId,
      lecture,
      segments,
      clips,
      concepts,
      inkPages,
    });

    await mutateStore((draft) => {
      const target = draft.lectures.find((item) => item.id === lectureId);
      if (!target) return;

      target.status = "ready";
      target.processingProgress = 1;
      target.processingStage = "completed";
      target.processingError = null;
      target.durationMs = totalDurationMs;
      target.professorLabel =
        segments.find((s) => s.speakerRole === "professor" || s.speakerRole === "likely_professor")
          ?.speakerLabel ?? "Instructor";
      target.professorConfidence = professorResult?.score ?? 0.9;
      target.topicLabels = topicLabels;
      target.transcriptSegmentCount = segments.length;
      if (!target.audioUrl && audioAsset?.publicUrl) {
        target.audioUrl = audioAsset.publicUrl;
      }
      target.updatedAt = new Date().toISOString();

      draft.transcripts[lectureId] = segments;
      draft.notes[lectureId] = notes;
      draft.clips[lectureId] = clips;

      // Merge newly extracted course concepts without duplicating labels
      const existingConcepts = draft.concepts[lecture.courseId] ?? [];
      const byLabel = new Map(existingConcepts.map((c) => [c.label.toLowerCase(), c]));
      const idRemap = new Map<string, string>();
      for (const concept of concepts) {
        const prev = byLabel.get(concept.label.toLowerCase());
        if (prev) {
          idRemap.set(concept.id, prev.id);
        } else {
          existingConcepts.push(concept);
          byLabel.set(concept.label.toLowerCase(), concept);
          idRemap.set(concept.id, concept.id);
          draft.mastery[concept.id] = {
            conceptId: concept.id,
            label: concept.label,
            mastery: concept.mastery ?? 0.45,
            confidence: 0.55,
            lastReviewedAt: null,
            dueAt: new Date().toISOString(),
            prerequisiteGapIds: [],
            commonErrors: [],
          };
        }
      }
      draft.concepts[lecture.courseId] = existingConcepts;

      const existingEdges = draft.conceptEdges[lecture.courseId] ?? [];
      for (const edge of edges) {
        const src = idRemap.get(edge.sourceConceptId) ?? edge.sourceConceptId;
        const dst = idRemap.get(edge.targetConceptId) ?? edge.targetConceptId;
        if (
          src !== dst &&
          !existingEdges.some(
            (e) => e.sourceConceptId === src && e.targetConceptId === dst && e.kind === edge.kind,
          )
        ) {
          existingEdges.push({ ...edge, sourceConceptId: src, targetConceptId: dst });
        }
      }
      draft.conceptEdges[lecture.courseId] = existingEdges;

      const otherFlashcards = (draft.flashcards[lecture.courseId] ?? []).filter(
        (fc) => fc.lectureId !== lectureId,
      );
      draft.flashcards[lecture.courseId] = [
        ...otherFlashcards,
        ...flashcards.map((fc) => ({
          ...fc,
          conceptId: fc.conceptId ? (idRemap.get(fc.conceptId) ?? fc.conceptId) : null,
        })),
      ];
    });

    return {
      status: "ready",
      segmentCount: segments.length,
      clipCount: clips.length,
      conceptCount: concepts.length,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing failed";
    await mutateStore((draft) => {
      const target = draft.lectures.find((item) => item.id === lectureId);
      if (target) {
        target.status = "failed";
        target.processingStage = "failed";
        target.processingError = message;
        target.updatedAt = new Date().toISOString();
      }
    });
    return { status: "failed", segmentCount: 0, clipCount: 0, conceptCount: 0, error: message };
  }
}
