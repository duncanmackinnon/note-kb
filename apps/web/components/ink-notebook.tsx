"use client";

import type {
  AudioClipManifest,
  InkEvidenceAnchor,
  InkPoint,
  InkStroke,
  InkTool,
  NoteDocument,
  TranscriptSegment,
} from "@note-kb/contracts";
import React from "react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { createBrowserId } from "@/lib/browser-id";
import { buildInkEvidenceAnchors, summarizeInkAnchors } from "@/lib/ink-linking";

type InkNotebookProps = {
  storageKey: string;
  title?: string;
  description?: string;
  compact?: boolean;
  className?: string;
  linkContext?: InkLinkContext;
};

export type InkLinkContext = {
  lectureDurationMs?: number;
  activeRecording?: {
    id: string;
    label: string;
    elapsedMs: number;
  };
  notes?: Pick<NoteDocument, "blocks">;
  transcript?: TranscriptSegment[];
  clips?: AudioClipManifest[];
  onOpenNoteBlock?: (blockId: string) => void;
  onOpenTranscriptSegment?: (segmentId: string) => void;
  onPlayClip?: (clip: AudioClipManifest) => void | Promise<void>;
};

const defaultPenColor = "#243b69";
const penColors = [defaultPenColor, "#12151f", "#7a315f"];

export function InkNotebook({
  storageKey,
  title = "Traditional ink notebook",
  description = "Write with a stylus, touch, or mouse. Ink is saved locally in this browser.",
  compact = false,
  className,
  linkContext,
}: InkNotebookProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const strokesRef = useRef<InkStroke[]>([]);
  const [tool, setTool] = useState<InkTool>("pen");
  const [color, setColor] = useState(defaultPenColor);
  const [status, setStatus] = useState("Ready for stylus input.");
  const linkedStrokeCount = useMemo(
    () => strokes.filter((stroke) => stroke.anchors.length > 0).length,
    [strokes],
  );
  const anchorSummary = useMemo(() => summarizeInkAnchors(strokes), [strokes]);

  function buildAnchorsForY(y: number): InkEvidenceAnchor[] {
    if (!linkContext) return [];
    const anchors = buildInkEvidenceAnchors({
      y,
      ...(linkContext.activeRecording
        ? { timestampMs: linkContext.activeRecording.elapsedMs }
        : {}),
      ...(linkContext.lectureDurationMs !== undefined
        ? { lectureDurationMs: linkContext.lectureDurationMs }
        : {}),
      ...(linkContext.notes ? { notes: linkContext.notes } : {}),
      transcript: linkContext.transcript ?? [],
      clips: linkContext.clips ?? [],
    });
    if (!linkContext.activeRecording) return anchors;

    return [
      ...anchors,
      {
        id: `audio:${linkContext.activeRecording.id}:${Math.max(
          0,
          Math.floor(linkContext.activeRecording.elapsedMs / 1000),
        )}`,
        kind: "audio_clip",
        targetId: linkContext.activeRecording.id,
        label: `${linkContext.activeRecording.label} · ${formatTimestamp(
          linkContext.activeRecording.elapsedMs,
        )}`,
        confidence: 0.95,
        linkMethod: "time_proximity",
        startMs: Math.max(0, linkContext.activeRecording.elapsedMs - 2500),
        endMs: linkContext.activeRecording.elapsedMs + 2500,
        quote: "Captured while this stroke was written.",
      },
    ];
  }

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const pixelRatio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawNotebookPage(context, width, height);
    for (const stroke of strokesRef.current) drawStroke(context, stroke, width, height);
  }, []);

  useEffect(() => {
    const loadHandle = window.setTimeout(() => {
      const storedStrokes = readStoredStrokes(storageKey);
      strokesRef.current = storedStrokes;
      setStrokes(storedStrokes);
      redraw();
    }, 0);
    return () => window.clearTimeout(loadHandle);
  }, [redraw, storageKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const pixelRatio = window.devicePixelRatio || 1;
      const bounds = canvas.getBoundingClientRect();
      const nextWidth = Math.max(320, Math.floor(bounds.width * pixelRatio));
      const nextHeight = Math.max(260, Math.floor(bounds.height * pixelRatio));

      if (canvas.width !== nextWidth) canvas.width = nextWidth;
      if (canvas.height !== nextHeight) canvas.height = nextHeight;
      redraw();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    return () => observer.disconnect();
  }, [redraw]);

  const commitStrokes = useCallback(
    (nextStrokes: InkStroke[], nextStatus: string) => {
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      redraw();

      try {
        window.localStorage.setItem(storageKey, JSON.stringify(nextStrokes));
        setStatus(nextStatus);
      } catch {
        setStatus("Ink was captured, but browser storage is full or unavailable.");
      }
    },
    [redraw, storageKey],
  );

  function beginStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.preventDefault();
    const canvas = event.currentTarget;
    canvas.setPointerCapture(event.pointerId);

    const firstPoint = pointerToPoint(event);
    const stroke: InkStroke = {
      id: createBrowserId("ink-stroke"),
      tool,
      color: tool === "highlighter" ? "#f4cc54" : color,
      width: tool === "highlighter" ? 18 : 2.8,
      points: [firstPoint],
      createdAt: new Date().toISOString(),
      anchors: buildAnchorsForY(firstPoint.y),
    };

    activeStrokeRef.current = stroke;
    strokesRef.current = [...strokesRef.current, stroke];
    setStatus(event.pointerType === "pen" ? "Stylus input active." : "Ink input active.");
    redraw();
  }

  function continueStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;

    event.preventDefault();
    stroke.points.push(pointerToPoint(event));
    redraw();
  }

  function endStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!activeStrokeRef.current) return;
    event.preventDefault();
    const anchorCount = activeStrokeRef.current.anchors.length;
    activeStrokeRef.current = null;
    commitStrokes(
      [...strokesRef.current],
      anchorCount
        ? `Saved locally with ${anchorCount} evidence ${anchorCount === 1 ? "link" : "links"}.`
        : "Saved locally.",
    );
  }

  function undoStroke() {
    commitStrokes(strokesRef.current.slice(0, -1), "Last stroke removed.");
  }

  function clearPage() {
    commitStrokes([], "Page cleared.");
  }

  function relinkStrokes() {
    if (!linkContext) return;
    const nextStrokes = strokesRef.current.map((stroke) => ({
      ...stroke,
      anchors: buildAnchorsForY(strokeCenterY(stroke)),
    }));
    const nextLinkedStrokeCount = nextStrokes.filter((stroke) => stroke.anchors.length > 0).length;
    commitStrokes(
      nextStrokes,
      `Relinked ${nextLinkedStrokeCount} ${nextLinkedStrokeCount === 1 ? "stroke" : "strokes"} to lecture evidence.`,
    );
  }

  function exportPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const link = document.createElement("a");
    link.download = "note-tool-ink-notes.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    setStatus("PNG exported.");
  }

  function exportJson() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            storageKey,
            strokes,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = "note-tool-linked-ink-notes.json";
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Linked ink JSON exported.");
  }

  return (
    <section
      className={[
        "ink-notebook",
        compact ? "ink-notebook-compact" : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="ink-notebook-header">
        <div>
          <span className="ink-kicker">Stylus notebook</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <div className="ink-status" aria-live="polite">
          {status}
        </div>
      </div>

      <div className="ink-session-summary" aria-label="Notebook session summary">
        <span>{strokes.length} {strokes.length === 1 ? "stroke" : "strokes"}</span>
        <span>{linkedStrokeCount} linked</span>
        <span>{tool === "highlighter" ? "Highlighter" : "Pen"} selected</span>
      </div>

      <div className="ink-toolbar" aria-label="Ink controls">
        <button
          aria-pressed={tool === "pen"}
          className={tool === "pen" ? "active" : ""}
          type="button"
          onClick={() => setTool("pen")}
        >
          Pen
        </button>
        <button
          aria-pressed={tool === "highlighter"}
          className={tool === "highlighter" ? "active" : ""}
          type="button"
          onClick={() => setTool("highlighter")}
        >
          Highlighter
        </button>
        <div className="ink-palette" aria-label="Pen color">
          {penColors.map((penColor) => (
            <button
              aria-label={`Use ${penColor} ink`}
              className={color === penColor ? "active" : ""}
              key={penColor}
              style={{ background: penColor }}
              type="button"
              onClick={() => {
                setColor(penColor);
                setTool("pen");
              }}
            />
          ))}
        </div>
        <button type="button" onClick={undoStroke} disabled={strokes.length === 0}>
          Undo
        </button>
        <button type="button" onClick={clearPage} disabled={strokes.length === 0}>
          Clear
        </button>
        {linkContext ? (
          <button type="button" onClick={relinkStrokes} disabled={strokes.length === 0}>
            Relink evidence
          </button>
        ) : null}
        <button type="button" onClick={exportPng}>
          Export PNG
        </button>
        <button type="button" onClick={exportJson} disabled={strokes.length === 0}>
          Export JSON
        </button>
      </div>

      <div className="ink-canvas-frame">
        {strokes.length === 0 ? (
          <div className="ink-empty-hint" aria-hidden="true">
            <strong>Write here</strong>
            <span>Try a short definition, a diagram, or a question mark beside an unclear moment.</span>
          </div>
        ) : null}
        <canvas
          ref={canvasRef}
          aria-label="Freehand notebook page"
          className="ink-canvas"
          onPointerCancel={endStroke}
          onPointerDown={beginStroke}
          onPointerLeave={endStroke}
          onPointerMove={continueStroke}
          onPointerUp={endStroke}
        />
      </div>

      {linkContext ? (
        <div className="ink-links-panel">
          <div className="ink-links-heading">
            <strong>Linked lecture evidence</strong>
            <span>
              {linkedStrokeCount}/{strokes.length} strokes linked
            </span>
          </div>
          {anchorSummary.length ? (
            <ul className="ink-link-list">
              {anchorSummary.slice(0, 8).map((anchor) => (
                <InkAnchorRow
                  anchor={anchor}
                  key={anchor.id}
                  linkContext={linkContext}
                />
              ))}
            </ul>
          ) : (
            <p className="ink-empty-links">
              Write on the page, then each stroke will be attached to nearby notes,
              transcript evidence, and audio clips.
            </p>
          )}
        </div>
      ) : null}

      <div className="ink-superpowers">
        <strong>Linked context</strong>
        <ul>
          {linkContext ? (
            <>
              <li>Each stroke is saved with nearby note, transcript, and audio anchors.</li>
              <li>Recording-time strokes keep an audio timestamp while the lecture is captured.</li>
              <li>OCR can add semantic text matches later without changing the saved ink shape.</li>
            </>
          ) : (
            <>
              <li>Ink persists locally per workspace so your phone/tablet can be used as paper.</li>
              <li>PNG export lets handwritten pages become source material for review.</li>
              <li>Lecture evidence links appear when a processed lecture context is available.</li>
            </>
          )}
        </ul>
      </div>
    </section>
  );
}

function InkAnchorRow({
  anchor,
  linkContext,
}: {
  anchor: InkEvidenceAnchor & { strokeCount: number };
  linkContext: InkLinkContext;
}) {
  const clip =
    anchor.kind === "audio_clip"
      ? linkContext.clips?.find((candidate) => candidate.id === anchor.targetId)
      : undefined;
  const hasAction =
    (anchor.kind === "note_block" && linkContext.onOpenNoteBlock) ||
    (anchor.kind === "transcript_segment" && linkContext.onOpenTranscriptSegment) ||
    (anchor.kind === "audio_clip" && clip && linkContext.onPlayClip);

  function followAnchor() {
    if (anchor.kind === "note_block") {
      linkContext.onOpenNoteBlock?.(anchor.targetId);
    } else if (anchor.kind === "transcript_segment") {
      linkContext.onOpenTranscriptSegment?.(anchor.targetId);
    } else if (clip) {
      void linkContext.onPlayClip?.(clip);
    }
  }

  return (
    <li className={`ink-link-row ink-link-${anchor.kind}`}>
      <div>
        <span>{anchorKindLabel(anchor.kind)}</span>
        <strong>{anchor.label}</strong>
        <small>
          {anchor.strokeCount} {anchor.strokeCount === 1 ? "stroke" : "strokes"} ·{" "}
          {Math.round(anchor.confidence * 100)}% · {anchor.linkMethod.replaceAll("_", " ")}
          {anchor.startMs !== undefined ? ` · ${formatTimestamp(anchor.startMs)}` : ""}
        </small>
        {anchor.quote ? <p>{anchor.quote}</p> : null}
      </div>
      {hasAction ? (
        <button type="button" onClick={followAnchor}>
          {anchor.kind === "audio_clip"
            ? "Play"
            : anchor.kind === "transcript_segment"
              ? "Open transcript"
              : "Open note"}
        </button>
      ) : null}
    </li>
  );
}

function pointerToPoint(event: ReactPointerEvent<HTMLCanvasElement>): InkPoint {
  const bounds = event.currentTarget.getBoundingClientRect();
  const pressure =
    event.pressure && event.pressure > 0
      ? event.pressure
      : event.pointerType === "mouse"
        ? 0.44
        : 0.72;

  return {
    x: clamp((event.clientX - bounds.left) / bounds.width),
    y: clamp((event.clientY - bounds.top) / bounds.height),
    pressure,
  };
}

function drawNotebookPage(context: CanvasRenderingContext2D, width: number, height: number) {
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#fffefa";
  context.fillRect(0, 0, width, height);

  context.strokeStyle = "#d7e6f2";
  context.lineWidth = 1;
  for (let y = 32; y < height; y += 30) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  context.strokeStyle = "#f1b8b8";
  context.beginPath();
  context.moveTo(62, 0);
  context.lineTo(62, height);
  context.stroke();
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: InkStroke,
  width: number,
  height: number,
) {
  const [firstPoint, ...restPoints] = stroke.points;
  if (!firstPoint) return;

  context.save();
  context.globalCompositeOperation = stroke.tool === "highlighter" ? "multiply" : "source-over";
  context.strokeStyle = stroke.color;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.globalAlpha = stroke.tool === "highlighter" ? 0.34 : 0.92;

  if (!restPoints.length) {
    context.beginPath();
    context.arc(firstPoint.x * width, firstPoint.y * height, stroke.width / 2, 0, Math.PI * 2);
    context.fillStyle = stroke.color;
    context.fill();
    context.restore();
    return;
  }

  let previous = firstPoint;
  for (const point of restPoints) {
    context.beginPath();
    context.moveTo(previous.x * width, previous.y * height);
    context.lineTo(point.x * width, point.y * height);
    context.lineWidth = stroke.width * (0.72 + point.pressure * 0.66);
    context.stroke();
    previous = point;
  }

  context.restore();
}

function strokeCenterY(stroke: InkStroke): number {
  if (!stroke.points.length) return 0.5;
  return (
    stroke.points.reduce((total, point) => total + point.y, 0) / stroke.points.length
  );
}

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function readStoredStrokes(storageKey: string): InkStroke[] {
  if (typeof window === "undefined") return [];

  try {
    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as unknown;
    return Array.isArray(parsed)
      ? parsed
          .map((candidate) => normalizeStoredStroke(candidate))
          .filter((candidate): candidate is InkStroke => Boolean(candidate))
      : [];
  } catch {
    window.localStorage.removeItem(storageKey);
    return [];
  }
}

function normalizeStoredStroke(candidate: unknown): InkStroke | null {
  if (!isRecord(candidate)) return null;
  const points = Array.isArray(candidate.points)
    ? candidate.points
        .map((point) => normalizeStoredPoint(point))
        .filter((point): point is InkPoint => Boolean(point))
    : [];
  if (!points.length) return null;

  const tool: InkTool = candidate.tool === "highlighter" ? "highlighter" : "pen";
  const fallbackWidth = tool === "highlighter" ? 18 : 2.8;

  return {
    id: typeof candidate.id === "string" ? candidate.id : createBrowserId("ink-stroke"),
    tool,
    color: typeof candidate.color === "string" ? candidate.color : defaultPenColor,
    width:
      typeof candidate.width === "number" && candidate.width > 0
        ? candidate.width
        : fallbackWidth,
    points,
    createdAt:
      typeof candidate.createdAt === "string"
        ? candidate.createdAt
        : new Date(0).toISOString(),
    anchors: Array.isArray(candidate.anchors)
      ? candidate.anchors.filter(isInkEvidenceAnchor)
      : [],
  };
}

function normalizeStoredPoint(candidate: unknown): InkPoint | null {
  if (!isRecord(candidate)) return null;
  if (
    typeof candidate.x !== "number" ||
    typeof candidate.y !== "number" ||
    typeof candidate.pressure !== "number"
  ) {
    return null;
  }
  return {
    x: clamp(candidate.x),
    y: clamp(candidate.y),
    pressure: clamp(candidate.pressure),
  };
}

function isInkEvidenceAnchor(candidate: unknown): candidate is InkEvidenceAnchor {
  if (!isRecord(candidate)) return false;
  return (
    typeof candidate.id === "string" &&
    (candidate.kind === "note_block" ||
      candidate.kind === "transcript_segment" ||
      candidate.kind === "audio_clip") &&
    typeof candidate.targetId === "string" &&
    typeof candidate.label === "string" &&
    typeof candidate.confidence === "number" &&
    (candidate.linkMethod === "page_position" ||
      candidate.linkMethod === "time_proximity" ||
      candidate.linkMethod === "manual" ||
      candidate.linkMethod === "ocr_text")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function anchorKindLabel(kind: InkEvidenceAnchor["kind"]) {
  switch (kind) {
    case "note_block":
      return "Generated note";
    case "audio_clip":
      return "Recorded audio";
    case "transcript_segment":
      return "Transcript";
  }
}

function formatTimestamp(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds,
    ).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}
