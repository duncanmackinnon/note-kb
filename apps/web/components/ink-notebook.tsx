"use client";

import type {
  AudioClipManifest,
  InkPage,
  InkPoint,
  InkStroke,
  InkTool,
  NoteDocument,
  PaperTemplate,
  TranscriptSegment,
} from "@note-kb/contracts";
import { formatTimestamp } from "@note-kb/note-schema";
import {
  Download,
  Eraser,
  Highlighter,
  MousePointerClick,
  PenLine,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  Volume2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { createBrowserId } from "@/lib/browser-id";
import {
  buildInkEvidenceAnchors,
  findHitStroke,
  summarizeInkAnchors,
} from "@/lib/ink-linking";

export type InkLinkContext = {
  lectureDurationMs?: number;
  currentTimeMs?: number;
  isAudioActive?: boolean;
  notes?: Pick<NoteDocument, "blocks"> | null;
  transcript?: TranscriptSegment[];
  clips?: AudioClipManifest[];
  onSeekAudioMs?: (timestampMs: number) => void;
  onOpenNoteBlock?: (blockId: string) => void;
  onOpenTranscriptSegment?: (segmentId: string) => void;
  onPlayClip?: (clip: AudioClipManifest) => void;
};

type InkNotebookProps = {
  lectureId: string;
  workspaceId: string;
  initialPages: InkPage[];
  linkContext?: InkLinkContext;
  onPagesChange?: (pages: InkPage[]) => void;
};

const PAGE_WIDTH = 816;
const PAGE_HEIGHT = 1056;

const PEN_COLORS = [
  { value: "#1e3a8a", label: "Navy ink" },
  { value: "#18181b", label: "Carbon black" },
  { value: "#9f1239", label: "Crimson" },
  { value: "#14532d", label: "Forest green" },
];

const HIGHLIGHTER_COLORS = [
  { value: "#facc15", label: "Amber highlighter" },
  { value: "#38bdf8", label: "Sky highlighter" },
  { value: "#4ade80", label: "Mint highlighter" },
];

const STROKE_WIDTHS = [
  { value: 1.8, label: "Fine" },
  { value: 2.8, label: "Medium" },
  { value: 4.4, label: "Bold" },
];

export function InkNotebook({
  lectureId,
  workspaceId,
  initialPages,
  linkContext,
  onPagesChange,
}: InkNotebookProps) {
  const templateSelectId = useId();
  const [pages, setPages] = useState<InkPage[]>(() =>
    initialPages.length > 0
      ? initialPages
      : [
          {
            id: `ink-page-${lectureId}-1`,
            workspaceId,
            lectureId,
            pageNumber: 1,
            paperTemplate: "cornell",
            strokes: [],
            updatedAt: new Date().toISOString(),
          },
        ],
  );
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [tool, setTool] = useState<InkTool>("pen");
  const [penColor, setPenColor] = useState(PEN_COLORS[0]!.value);
  const [highlighterColor, setHighlighterColor] = useState(HIGHLIGHTER_COLORS[0]!.value);
  const [penWidth, setPenWidth] = useState(2.6);
  const [zoom, setZoom] = useState(1);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "local">("saved");
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [redoByPage, setRedoByPage] = useState<Record<string, InkStroke[]>>({});

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const strokeStartWallMsRef = useRef<number>(0);
  const isPointerDownRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentPage = pages[activePageIndex] ?? pages[0]!;
  const selectedStroke = useMemo(
    () => currentPage.strokes.find((s) => s.id === selectedStrokeId) ?? null,
    [currentPage.strokes, selectedStrokeId],
  );
  const anchorSummary = useMemo(
    () => summarizeInkAnchors(currentPage.strokes),
    [currentPage.strokes],
  );

  const persistPages = useCallback(
    (nextPages: InkPage[]) => {
      onPagesChange?.(nextPages);
      try {
        window.localStorage.setItem(`note-kb:ink:${lectureId}`, JSON.stringify(nextPages));
      } catch {
        // Ignore storage quota errors
      }
      setSaveState("saving");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        try {
          const response = await fetch(`/api/v1/lectures/${lectureId}/ink`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pages: nextPages }),
          });
          setSaveState(response.ok ? "saved" : "local");
        } catch {
          setSaveState("local");
        }
      }, 450);
    },
    [lectureId, onPagesChange],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const renderCanvas = useCallback(
    (page: InkPage, inFlight: InkStroke | null, highlightedId: string | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2.5) : 1;
      const pixelW = Math.round(PAGE_WIDTH * zoom * dpr);
      const pixelH = Math.round(PAGE_HEIGHT * zoom * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(zoom * dpr, zoom * dpr);

      // Paper sheet background
      ctx.fillStyle = "#fdfcf9";
      ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

      drawPaperTemplate(ctx, page.paperTemplate);

      const allStrokes = inFlight ? [...page.strokes, inFlight] : page.strokes;

      // Render highlighters beneath pen ink so handwriting remains sharp
      const highlighters = allStrokes.filter((s) => s.tool === "highlighter");
      const pens = allStrokes.filter((s) => s.tool !== "highlighter");

      for (const stroke of highlighters) {
        drawSmoothStroke(ctx, stroke, stroke.id === highlightedId);
      }
      for (const stroke of pens) {
        drawSmoothStroke(ctx, stroke, stroke.id === highlightedId);
      }

      // Draw subtle timestamp pins in the left margin for time-anchored strokes
      const shownBuckets = new Set<number>();
      for (const stroke of page.strokes) {
        if (typeof stroke.lectureTimestampMs !== "number" || stroke.points.length === 0) continue;
        const avgY =
          stroke.points.reduce((sum, p) => sum + p.y, 0) / stroke.points.length;
        const rowBucket = Math.round((avgY * PAGE_HEIGHT) / 28);
        if (shownBuckets.has(rowBucket)) continue;
        shownBuckets.add(rowBucket);

        const badgeY = Math.max(24, Math.min(PAGE_HEIGHT - 16, avgY * PAGE_HEIGHT));
        ctx.save();
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillStyle = stroke.id === highlightedId ? "#1d4ed8" : "#64748b";
        ctx.fillText(formatTimestamp(stroke.lectureTimestampMs), 12, badgeY + 3);
        ctx.restore();
      }

      ctx.restore();
    },
    [zoom],
  );

  useEffect(() => {
    renderCanvas(currentPage, activeStrokeRef.current, selectedStrokeId);
  }, [currentPage, renderCanvas, selectedStrokeId]);

  function updateCurrentPage(updater: (page: InkPage) => InkPage) {
    setPages((prev) => {
      const next = prev.map((p, idx) =>
        idx === activePageIndex ? { ...updater(p), updatedAt: new Date().toISOString() } : p,
      );
      persistPages(next);
      return next;
    });
  }

  function normalizedPointFromEvent(event: ReactPointerEvent<HTMLCanvasElement>): InkPoint {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    const pressure =
      event.pointerType === "pen"
        ? Math.max(0.15, Math.min(1, event.pressure || 0.55))
        : 0.55;
    return {
      x,
      y,
      pressure,
      tOffsetMs: Math.max(0, Math.round(performance.now() - strokeStartWallMsRef.current)),
    };
  }

  function eraseAtPoint(pt: InkPoint) {
    const hit = findHitStroke(currentPage.strokes, pt.x, pt.y, 0.018);
    if (!hit) return;
    if (selectedStrokeId === hit.id) setSelectedStrokeId(null);
    updateCurrentPage((page) => ({
      ...page,
      strokes: page.strokes.filter((s) => s.id !== hit.id),
    }));
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    isPointerDownRef.current = true;
    strokeStartWallMsRef.current = performance.now();
    const point = normalizedPointFromEvent(event);

    if (tool === "select") {
      const hit = findHitStroke(currentPage.strokes, point.x, point.y, 0.022);
      setSelectedStrokeId(hit?.id ?? null);
      if (hit && typeof hit.lectureTimestampMs === "number") {
        linkContext?.onSeekAudioMs?.(hit.lectureTimestampMs);
      }
      isPointerDownRef.current = false;
      return;
    }

    if (tool === "eraser") {
      eraseAtPoint(point);
      return;
    }

    const liveMs =
      linkContext?.isAudioActive && typeof linkContext.currentTimeMs === "number"
        ? Math.max(0, Math.round(linkContext.currentTimeMs))
        : typeof linkContext?.currentTimeMs === "number" && linkContext.currentTimeMs > 0
          ? Math.round(linkContext.currentTimeMs)
          : null;

    const stroke: InkStroke = {
      id: createBrowserId("stroke"),
      tool,
      color: tool === "highlighter" ? highlighterColor : penColor,
      width: tool === "highlighter" ? 16 : penWidth,
      points: [point],
      createdAt: new Date().toISOString(),
      lectureTimestampMs: liveMs,
      anchors: [],
    };
    activeStrokeRef.current = stroke;
    renderCanvas(currentPage, stroke, selectedStrokeId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!isPointerDownRef.current) return;
    const point = normalizedPointFromEvent(event);

    if (tool === "eraser") {
      eraseAtPoint(point);
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;
    const prev = active.points.at(-1);
    if (prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 0.0012) {
      return;
    }
    active.points.push(point);
    renderCanvas(currentPage, active, selectedStrokeId);
  }

  function finishStroke() {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    const active = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!active) return;

    const avgY =
      active.points.reduce((sum, p) => sum + p.y, 0) / Math.max(1, active.points.length);

    const anchors = linkContext
      ? buildInkEvidenceAnchors({
          y: avgY,
          ...(typeof active.lectureTimestampMs === "number"
            ? { timestampMs: active.lectureTimestampMs }
            : {}),
          ...(linkContext.lectureDurationMs !== undefined
            ? { lectureDurationMs: linkContext.lectureDurationMs }
            : {}),
          ...(linkContext.notes ? { notes: linkContext.notes } : {}),
          ...(linkContext.transcript ? { transcript: linkContext.transcript } : {}),
          ...(linkContext.clips ? { clips: linkContext.clips } : {}),
        })
      : [];

    const finalized: InkStroke = { ...active, anchors };
    setRedoByPage((prev) => ({ ...prev, [currentPage.id]: [] }));
    updateCurrentPage((page) => ({
      ...page,
      strokes: [...page.strokes, finalized],
    }));
  }

  function handleUndo() {
    if (currentPage.strokes.length === 0) return;
    const popped = currentPage.strokes.at(-1)!;
    setRedoByPage((prev) => ({
      ...prev,
      [currentPage.id]: [...(prev[currentPage.id] ?? []), popped],
    }));
    updateCurrentPage((page) => ({
      ...page,
      strokes: page.strokes.slice(0, -1),
    }));
  }

  function handleRedo() {
    const stack = redoByPage[currentPage.id] ?? [];
    if (stack.length === 0) return;
    const restored = stack.at(-1)!;
    setRedoByPage((prev) => ({
      ...prev,
      [currentPage.id]: stack.slice(0, -1),
    }));
    updateCurrentPage((page) => ({
      ...page,
      strokes: [...page.strokes, restored],
    }));
  }

  function handleAddPage() {
    const newPage: InkPage = {
      id: createBrowserId("ink-page"),
      workspaceId,
      lectureId,
      pageNumber: pages.length + 1,
      paperTemplate: currentPage.paperTemplate,
      strokes: [],
      updatedAt: new Date().toISOString(),
    };
    const next = [...pages, newPage];
    setPages(next);
    setActivePageIndex(next.length - 1);
    persistPages(next);
  }

  function handleExportPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `lecture-notes-p${currentPage.pageNumber}.png`;
    link.click();
  }

  const activeColors = tool === "highlighter" ? HIGHLIGHTER_COLORS : PEN_COLORS;
  const activeColorValue = tool === "highlighter" ? highlighterColor : penColor;
  const redoStack = redoByPage[currentPage.id] ?? [];

  return (
    <div className="ink-studio">
      <div className="ink-toolbar" role="toolbar" aria-label="Notebook drawing tools">
        <div className="ink-tool-group">
          <button
            type="button"
            aria-pressed={tool === "pen"}
            className={`ink-tool-btn ${tool === "pen" ? "active" : ""}`}
            onClick={() => setTool("pen")}
            title="Stylus Pen"
          >
            <PenLine size={15} aria-hidden="true" />
            <span>Pen</span>
          </button>
          <button
            type="button"
            aria-pressed={tool === "highlighter"}
            className={`ink-tool-btn ${tool === "highlighter" ? "active" : ""}`}
            onClick={() => setTool("highlighter")}
            title="Highlighter"
          >
            <Highlighter size={15} aria-hidden="true" />
            <span>Highlight</span>
          </button>
          <button
            type="button"
            aria-pressed={tool === "eraser"}
            className={`ink-tool-btn ${tool === "eraser" ? "active" : ""}`}
            onClick={() => setTool("eraser")}
            title="Stroke Eraser"
          >
            <Eraser size={15} aria-hidden="true" />
            <span>Erase</span>
          </button>
          <button
            type="button"
            aria-pressed={tool === "select"}
            className={`ink-tool-btn ${tool === "select" ? "active" : ""}`}
            onClick={() => setTool("select")}
            title="Tap any stroke to jump audio to when it was written"
          >
            <MousePointerClick size={15} aria-hidden="true" />
            <span>Audio Seek</span>
          </button>
        </div>

        {(tool === "pen" || tool === "highlighter") && (
          <div className="ink-tool-group">
            <div className="ink-swatches" role="group" aria-label="Ink colors">
              {activeColors.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  aria-label={swatch.label}
                  aria-pressed={activeColorValue === swatch.value}
                  className={`ink-swatch ${activeColorValue === swatch.value ? "active" : ""}`}
                  style={{ backgroundColor: swatch.value }}
                  onClick={() =>
                    tool === "highlighter"
                      ? setHighlighterColor(swatch.value)
                      : setPenColor(swatch.value)
                  }
                />
              ))}
            </div>
            {tool === "pen" && (
              <div className="ink-widths" role="group" aria-label="Stroke width">
                {STROKE_WIDTHS.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    aria-pressed={Math.abs(penWidth - w.value) < 0.2}
                    className={`ink-width-btn ${Math.abs(penWidth - w.value) < 0.2 ? "active" : ""}`}
                    onClick={() => setPenWidth(w.value)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="ink-tool-group">
          <label htmlFor={templateSelectId} className="muted-meta">
            Paper
          </label>
          <select
            id={templateSelectId}
            className="ink-template-select"
            value={currentPage.paperTemplate}
            onChange={(e) =>
              updateCurrentPage((page) => ({
                ...page,
                paperTemplate: e.target.value as PaperTemplate,
              }))
            }
          >
            <option value="cornell">Cornell Notes</option>
            <option value="ruled">Ruled Lines</option>
            <option value="grid">Dot / Math Grid</option>
            <option value="blank">Blank Sheet</option>
          </select>

          <button
            type="button"
            className="ink-icon-btn"
            onClick={handleUndo}
            disabled={currentPage.strokes.length === 0}
            aria-label="Undo stroke"
            title="Undo stroke"
          >
            <Undo2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ink-icon-btn"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Redo stroke"
            title="Redo stroke"
          >
            <Redo2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ink-icon-btn"
            onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
            aria-label="Zoom out notebook page"
            title="Zoom out"
          >
            <ZoomOut size={15} aria-hidden="true" />
          </button>
          <span className="ink-zoom-label">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="ink-icon-btn"
            onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
            aria-label="Zoom in notebook page"
            title="Zoom in"
          >
            <ZoomIn size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ink-icon-btn"
            onClick={handleExportPng}
            aria-label="Export page as PNG"
            title="Export page as PNG"
          >
            <Download size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ink-icon-btn"
            disabled={currentPage.strokes.length === 0}
            onClick={() => {
              if (window.confirm(`Clear all strokes on Page ${currentPage.pageNumber}?`)) {
                updateCurrentPage((page) => ({ ...page, strokes: [] }));
              }
            }}
            aria-label="Clear current page"
            title="Clear current page"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="ink-page-bar">
        <div className="ink-page-tabs" role="tablist" aria-label="Notebook pages">
          {pages.map((page, idx) => (
            <button
              key={page.id}
              type="button"
              role="tab"
              aria-selected={idx === activePageIndex}
              className={`ink-page-tab ${idx === activePageIndex ? "active" : ""}`}
              onClick={() => {
                setActivePageIndex(idx);
                setSelectedStrokeId(null);
              }}
            >
              Page {page.pageNumber}
              {page.strokes.length > 0 && (
                <span className="ink-stroke-pill">{page.strokes.length}</span>
              )}
            </button>
          ))}
          <button type="button" className="ink-page-add" onClick={handleAddPage}>
            <Plus size={14} aria-hidden="true" />
            <span>Add page</span>
          </button>
        </div>

        <div className="ink-status-cluster">
          {typeof linkContext?.currentTimeMs === "number" && (
            <span className="ink-time-indicator">
              {linkContext.isAudioActive ? "Recording/Playing" : "Timestamp"} ·{" "}
              <strong>{formatTimestamp(linkContext.currentTimeMs)}</strong>
            </span>
          )}
          <span className={`ink-save-badge ${saveState}`}>
            {saveState === "saving"
              ? "Saving..."
              : saveState === "saved"
                ? "Synced"
                : "Saved locally"}
          </span>
        </div>
      </div>

      {selectedStroke && (
        <div className="ink-selected-banner">
          <div>
            <strong>Selected stroke</strong>
            {typeof selectedStroke.lectureTimestampMs === "number" ? (
              <span>
                {" "}
                · Written at <code>{formatTimestamp(selectedStroke.lectureTimestampMs)}</code>
              </span>
            ) : (
              <span> · No active audio timestamp when written</span>
            )}
          </div>
          <div className="ink-selected-actions">
            {typeof selectedStroke.lectureTimestampMs === "number" && linkContext?.onSeekAudioMs && (
              <button
                type="button"
                className="btn-secondary btn-xs"
                onClick={() => linkContext.onSeekAudioMs?.(selectedStroke.lectureTimestampMs!)}
              >
                <Volume2 size={13} aria-hidden="true" />
                <span>Play @ {formatTimestamp(selectedStroke.lectureTimestampMs)}</span>
              </button>
            )}
            <button
              type="button"
              className="btn-ghost btn-xs"
              onClick={() => setSelectedStrokeId(null)}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Deselect</span>
            </button>
          </div>
        </div>
      )}

      <div className="ink-stage">
        <div
          className="ink-sheet-frame"
          style={{
            width: `${Math.round(PAGE_WIDTH * zoom)}px`,
            maxWidth: "100%",
            aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}`,
          }}
        >
          <canvas
            ref={canvasRef}
            className={`ink-canvas tool-${tool}`}
            aria-label="Stylus lecture notebook page"
            style={{
              width: "100%",
              height: "auto",
              aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}`,
              display: "block",
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
          />
        </div>
      </div>

      {anchorSummary.length > 0 && (
        <div className="ink-anchors-footer">
          <span className="ink-anchors-label">Linked evidence on Page {currentPage.pageNumber}:</span>
          <div className="ink-anchor-chips">
            {anchorSummary.slice(0, 6).map((anchor) => (
              <button
                key={anchor.id}
                type="button"
                className="citation-chip"
                onClick={() => {
                  if (anchor.kind === "note_block") {
                    linkContext?.onOpenNoteBlock?.(anchor.targetId);
                  } else if (anchor.kind === "transcript_segment") {
                    linkContext?.onOpenTranscriptSegment?.(anchor.targetId);
                    if (anchor.startMs !== undefined) {
                      linkContext?.onSeekAudioMs?.(anchor.startMs);
                    }
                  } else if (anchor.kind === "audio_clip") {
                    const clip = linkContext?.clips?.find((c) => c.id === anchor.targetId);
                    if (clip && linkContext?.onPlayClip) {
                      linkContext.onPlayClip(clip);
                    } else if (anchor.startMs !== undefined) {
                      linkContext?.onSeekAudioMs?.(anchor.startMs);
                    }
                  }
                }}
              >
                <span>{anchor.label}</span>
                <small>{anchor.strokeCount}×</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function drawPaperTemplate(ctx: CanvasRenderingContext2D, template: PaperTemplate) {
  if (template === "blank") return;

  if (template === "grid") {
    ctx.fillStyle = "#cbd5e1";
    const step = 28;
    for (let y = 36; y < PAGE_HEIGHT - 24; y += step) {
      for (let x = 36; x < PAGE_WIDTH - 24; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  // Ruled or Cornell lines
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  const startY = 84;
  const lineSpacing = 32;
  const bottomLimit = template === "cornell" ? PAGE_HEIGHT - 168 : PAGE_HEIGHT - 36;

  for (let y = startY; y <= bottomLimit; y += lineSpacing) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(PAGE_WIDTH, y + 0.5);
    ctx.stroke();
  }

  // Header rule
  ctx.strokeStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.moveTo(0, 60.5);
  ctx.lineTo(PAGE_WIDTH, 60.5);
  ctx.stroke();

  if (template === "cornell") {
    // Left cue margin column + bottom summary divider
    ctx.strokeStyle = "#fca5a5";
    ctx.beginPath();
    ctx.moveTo(220.5, 60.5);
    ctx.lineTo(220.5, bottomLimit);
    ctx.stroke();

    ctx.strokeStyle = "#94a3b8";
    ctx.beginPath();
    ctx.moveTo(0, bottomLimit + 0.5);
    ctx.lineTo(PAGE_WIDTH, bottomLimit + 0.5);
    ctx.stroke();

    ctx.font = "600 10px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("CUES & QUESTIONS", 64, 50);
    ctx.fillText("LECTURE NOTES", 236, 50);
    ctx.fillText("SUMMARY", 24, bottomLimit + 22);
  } else {
    ctx.strokeStyle = "#fca5a5";
    ctx.beginPath();
    ctx.moveTo(76.5, 0);
    ctx.lineTo(76.5, PAGE_HEIGHT);
    ctx.stroke();
  }
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  isHighlighted: boolean,
) {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.color;
  ctx.globalAlpha = stroke.tool === "highlighter" ? 0.34 : 1;

  if (isHighlighted) {
    ctx.shadowColor = "#2563eb";
    ctx.shadowBlur = 6;
  }

  const avgPressure =
    pts.reduce((sum, p) => sum + p.pressure, 0) / pts.length;
  const effectiveWidth =
    stroke.tool === "highlighter"
      ? stroke.width
      : Math.max(1.1, stroke.width * (0.65 + avgPressure * 0.65));
  ctx.lineWidth = effectiveWidth;

  if (pts.length === 1) {
    const p = pts[0]!;
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(p.x * PAGE_WIDTH, p.y * PAGE_HEIGHT, effectiveWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0]!.x * PAGE_WIDTH, pts[0]!.y * PAGE_HEIGHT);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const curr = pts[i]!;
    const next = pts[i + 1]!;
    const midX = ((curr.x + next.x) / 2) * PAGE_WIDTH;
    const midY = ((curr.y + next.y) / 2) * PAGE_HEIGHT;
    ctx.quadraticCurveTo(curr.x * PAGE_WIDTH, curr.y * PAGE_HEIGHT, midX, midY);
  }
  const last = pts.at(-1)!;
  ctx.lineTo(last.x * PAGE_WIDTH, last.y * PAGE_HEIGHT);
  ctx.stroke();
  ctx.restore();
}
