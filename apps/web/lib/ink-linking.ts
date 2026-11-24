import type {
  AudioClipManifest,
  InkEvidenceAnchor,
  InkStroke,
  NoteBlock,
  NoteDocument,
  TranscriptSegment,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";

export type InkLinkInput = {
  y: number;
  timestampMs?: number;
  lectureDurationMs?: number;
  notes?: Pick<NoteDocument, "blocks">;
  transcript?: TranscriptSegment[];
  clips?: AudioClipManifest[];
};

export type InkAnchorSummary = InkEvidenceAnchor & {
  strokeCount: number;
};

export function buildInkEvidenceAnchors({
  y,
  timestampMs,
  lectureDurationMs,
  notes,
  transcript = [],
  clips = [],
}: InkLinkInput): InkEvidenceAnchor[] {
  const anchors: InkEvidenceAnchor[] = [];
  const normalizedY = clamp01(y);
  const blocks = notes?.blocks ?? [];
  const block = pickBlockForPagePosition(blocks, normalizedY);
  const noteAnchor = block ? anchorForNoteBlock(block) : null;

  if (noteAnchor) anchors.push(noteAnchor);

  const targetMs =
    timestampMs ??
    timestampMidpoint(noteAnchor) ??
    timestampFromNoteBlock(block) ??
    (lectureDurationMs ? Math.round(normalizedY * lectureDurationMs) : undefined);

  if (targetMs !== undefined) {
    const transcriptAnchor = nearestTranscriptAnchor(transcript, targetMs);
    if (transcriptAnchor) anchors.push(transcriptAnchor);

    const clipAnchor = nearestClipAnchor(clips, targetMs);
    if (clipAnchor) anchors.push(clipAnchor);
  }

  return dedupeAnchors(anchors);
}

export function summarizeInkAnchors(strokes: Pick<InkStroke, "anchors">[]): InkAnchorSummary[] {
  const byId = new Map<string, InkAnchorSummary>();

  for (const stroke of strokes) {
    const seenInStroke = new Set<string>();
    for (const anchor of stroke.anchors) {
      if (seenInStroke.has(anchor.id)) continue;
      seenInStroke.add(anchor.id);

      const current = byId.get(anchor.id);
      if (current) {
        current.strokeCount += 1;
        current.confidence = Math.max(current.confidence, anchor.confidence);
      } else {
        byId.set(anchor.id, { ...anchor, strokeCount: 1 });
      }
    }
  }

  return [...byId.values()].sort((a, b) => {
    if (a.kind !== b.kind) return kindRank(a.kind) - kindRank(b.kind);
    if (b.strokeCount !== a.strokeCount) return b.strokeCount - a.strokeCount;
    return b.confidence - a.confidence;
  });
}

export function distancePointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / lenSq);
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function findHitStroke(
  strokes: InkStroke[],
  x: number,
  y: number,
  radius = 0.02,
): InkStroke | null {
  for (let s = strokes.length - 1; s >= 0; s -= 1) {
    const stroke = strokes[s]!;
    const pts = stroke.points;
    if (pts.length === 0) continue;
    if (pts.length === 1) {
      if (Math.hypot(x - pts[0]!.x, y - pts[0]!.y) <= radius) {
        return stroke;
      }
      continue;
    }
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      if (distancePointToSegment(x, y, a.x, a.y, b.x, b.y) <= radius) {
        return stroke;
      }
    }
  }
  return null;
}

function pickBlockForPagePosition(blocks: NoteBlock[], y: number): NoteBlock | null {
  if (!blocks.length) return null;
  return blocks[Math.min(blocks.length - 1, Math.floor(y * blocks.length))] ?? null;
}

function anchorForNoteBlock(block: NoteBlock): InkEvidenceAnchor {
  const anchor: InkEvidenceAnchor = {
    id: `note:${block.id}`,
    kind: "note_block",
    targetId: block.id,
    label: noteBlockLabel(block),
    confidence: 0.72,
    linkMethod: "page_position",
  };
  const citation = block.citations.find((candidate) => candidate.startMs !== undefined);

  if (citation?.startMs !== undefined) anchor.startMs = citation.startMs;
  if (citation?.endMs !== undefined) anchor.endMs = citation.endMs;
  if (citation?.quote) anchor.quote = citation.quote;

  return anchor;
}

function nearestTranscriptAnchor(
  segments: TranscriptSegment[],
  targetMs: number,
): InkEvidenceAnchor | null {
  const segment = nearestByDistance(segments, (candidate) =>
    distanceToRange(targetMs, candidate.startMs, candidate.endMs),
  );
  if (!segment) return null;

  const distanceMs = distanceToRange(targetMs, segment.startMs, segment.endMs);
  const confidence = confidenceFromDistance(distanceMs, 12 * 60_000, 0.46);
  if (confidence < 0.42) return null;

  const text = segment.focusedText ?? segment.correctedText ?? segment.evidenceText;
  return {
    id: `transcript:${segment.id}`,
    kind: "transcript_segment",
    targetId: segment.id,
    label: `${segment.speakerLabel} · ${formatTimestamp(segment.startMs)}`,
    confidence,
    linkMethod: "time_proximity",
    startMs: segment.startMs,
    endMs: segment.endMs,
    quote: truncate(text, 150),
  };
}

function nearestClipAnchor(clips: AudioClipManifest[], targetMs: number): InkEvidenceAnchor | null {
  const clip = nearestByDistance(clips, (candidate) =>
    distanceToRange(targetMs, candidate.startMs, candidate.endMs),
  );
  if (!clip) return null;

  const distanceMs = distanceToRange(targetMs, clip.startMs, clip.endMs);
  const confidence =
    targetMs >= clip.startMs && targetMs <= clip.endMs
      ? 0.94
      : confidenceFromDistance(distanceMs, 30 * 60_000, 0.4);
  if (confidence < 0.38) return null;

  return {
    id: `audio:${clip.id}`,
    kind: "audio_clip",
    targetId: clip.id,
    label: `${clip.title} · ${formatTimestamp(clip.startMs)}`,
    confidence,
    linkMethod: "time_proximity",
    startMs: clip.startMs,
    endMs: clip.endMs,
    quote: truncate(clip.transcript, 150),
  };
}

function timestampFromNoteBlock(block: NoteBlock | null): number | undefined {
  const citation = block?.citations.find((candidate) => candidate.startMs !== undefined);
  if (!citation || citation.startMs === undefined) return undefined;
  return citation.endMs === undefined
    ? citation.startMs
    : Math.round((citation.startMs + citation.endMs) / 2);
}

function timestampMidpoint(anchor: InkEvidenceAnchor | null): number | undefined {
  if (!anchor || anchor.startMs === undefined) return undefined;
  return anchor.endMs === undefined
    ? anchor.startMs
    : Math.round((anchor.startMs + anchor.endMs) / 2);
}

function nearestByDistance<T>(items: T[], distance: (item: T) => number): T | null {
  let best: T | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const itemDistance = distance(item);
    if (itemDistance < bestDistance) {
      best = item;
      bestDistance = itemDistance;
    }
  }
  return best;
}

function distanceToRange(targetMs: number, startMs: number, endMs: number): number {
  if (targetMs < startMs) return startMs - targetMs;
  if (targetMs > endMs) return targetMs - endMs;
  return 0;
}

function confidenceFromDistance(distanceMs: number, windowMs: number, floor: number): number {
  const distancePenalty = Math.min(distanceMs / windowMs, 1) * (0.96 - floor);
  return roundConfidence(0.96 - distancePenalty);
}

function noteBlockLabel(block: NoteBlock): string {
  switch (block.type) {
    case "heading":
      return block.text;
    case "explanation":
      return block.title ?? truncate(block.text, 58);
    case "definition":
      return `Definition: ${block.term}`;
    case "equation":
      return `Equation: ${block.latex}`;
    case "example":
      return `Example: ${block.title}`;
    case "warning":
      return `Warning: ${block.title}`;
    case "examCue":
      return "Exam cue";
    case "diagram":
      return `Diagram: ${block.title}`;
    case "code":
      return `Code: ${block.language}`;
    case "transcriptExcerpt":
      return `Transcript excerpt · ${formatTimestamp(block.startMs)}`;
    case "audioClip":
      return block.caption;
    case "reconstruction":
      return "Contextual reconstruction";
  }
}

function dedupeAnchors(anchors: InkEvidenceAnchor[]): InkEvidenceAnchor[] {
  const byId = new Map<string, InkEvidenceAnchor>();
  for (const anchor of anchors) {
    const existing = byId.get(anchor.id);
    if (!existing || anchor.confidence > existing.confidence) byId.set(anchor.id, anchor);
  }
  return [...byId.values()];
}

function kindRank(kind: InkEvidenceAnchor["kind"]): number {
  switch (kind) {
    case "note_block":
      return 0;
    case "audio_clip":
      return 1;
    case "transcript_segment":
      return 2;
  }
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function roundConfidence(value: number): number {
  return Math.round(clamp01(value) * 100) / 100;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
