"use client";

import type {
  AudioClipManifest,
  EvidenceReference,
  NoteBlock,
  NoteDocument,
  SemanticZoomLevel,
} from "@note-kb/contracts";
import {
  filterBlocksForSemanticZoom,
  formatTimestamp,
  noteDocumentToHtml,
  noteDocumentToMarkdown,
} from "@note-kb/note-schema";
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Download,
  FileCode2,
  Play,
  Plus,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useMemo, useState } from "react";

import { MathExpression } from "@/components/math-expression";
import { createBrowserId } from "@/lib/browser-id";

type SemanticNotesViewProps = {
  lectureId: string;
  notes: NoteDocument | null;
  clips: AudioClipManifest[];
  zoomLevel: SemanticZoomLevel;
  currentTimeMs: number;
  highlightedBlockId?: string | null;
  onCitationClick: (citation: EvidenceReference) => void;
  onPlayClip: (clip: AudioClipManifest) => void;
  onNotesSaved: (updated: NoteDocument) => void;
  onTriggerProcess: () => void;
  isProcessing: boolean;
};

type NewBlockKind = "explanation" | "definition" | "equation" | "warning";

export function SemanticNotesView({
  lectureId,
  notes,
  clips,
  zoomLevel,
  currentTimeMs,
  highlightedBlockId,
  onCitationClick,
  onPlayClip,
  onNotesSaved,
  onTriggerProcess,
  isProcessing,
}: SemanticNotesViewProps) {
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [newKind, setNewKind] = useState<NewBlockKind>("explanation");
  const [titleOrTerm, setTitleOrTerm] = useState("");
  const [bodyOrDef, setBodyOrDef] = useState("");
  const [latexInput, setLatexInput] = useState("f(x_{k+1}) \\le f(x_k)");
  const [linkCurrentTimestamp, setLinkCurrentTimestamp] = useState(true);
  const [saving, setSaving] = useState(false);

  const visibleBlocks = useMemo(
    () => (notes ? filterBlocksForSemanticZoom(notes.blocks, zoomLevel) : []),
    [notes, zoomLevel],
  );

  if (!notes) {
    return (
      <div className="empty-panel-state">
        <BookOpenCheck size={28} />
        <h3>No structured notes generated yet</h3>
        <p>
          Upload or record lecture audio (or attach a VTT/SRT/text transcript) in the bar above,
          then run processing to build cited semantic notes.
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={isProcessing}
          onClick={onTriggerProcess}
        >
          <Sparkles size={15} />
          {isProcessing ? "Processing lecture…" : "Process lecture now"}
        </button>
      </div>
    );
  }

  function downloadFile(content: string, fileName: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleAddBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!notes) return;

    const citations: EvidenceReference[] =
      linkCurrentTimestamp && currentTimeMs >= 0
        ? [
            {
              id: createBrowserId("user-cite"),
              sourceType: "audio",
              sourceId: lectureId,
              label: `Student note @ ${formatTimestamp(currentTimeMs)}`,
              startMs: Math.round(currentTimeMs),
            },
          ]
        : [];

    const id = createBrowserId("block");
    let block: NoteBlock;
    if (newKind === "definition") {
      if (!titleOrTerm.trim() || !bodyOrDef.trim()) return;
      block = {
        id,
        type: "definition",
        term: titleOrTerm.trim(),
        definition: bodyOrDef.trim(),
        citations,
      };
    } else if (newKind === "equation") {
      if (!latexInput.trim()) return;
      block = {
        id,
        type: "equation",
        latex: latexInput.trim(),
        explanation: bodyOrDef.trim() || "Student-added equation note.",
        citations,
      };
    } else if (newKind === "warning") {
      if (!bodyOrDef.trim()) return;
      block = {
        id,
        type: "warning",
        title: titleOrTerm.trim() || "Note caveat",
        body: bodyOrDef.trim(),
        citations,
      };
    } else {
      if (!bodyOrDef.trim()) return;
      block = {
        id,
        type: "explanation",
        ...(titleOrTerm.trim() ? { title: titleOrTerm.trim() } : {}),
        text: bodyOrDef.trim(),
        citations,
      };
    }

    const updatedDoc: NoteDocument = {
      ...notes,
      blocks: [...notes.blocks, block],
    };

    setSaving(true);
    try {
      const res = await fetch(`/api/v1/lectures/${lectureId}/notes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedDoc),
      });
      if (res.ok) {
        const json = (await res.json()) as { data: NoteDocument };
        onNotesSaved(json.data);
      } else {
        onNotesSaved(updatedDoc);
      }
      setTitleOrTerm("");
      setBodyOrDef("");
      setShowAddBlock(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="notes-reader">
      <header className="notes-doc-header">
        <div className="notes-doc-meta">
          <span className="epistemic-tag tag-grounded">
            Evidence-grounded notes · v{notes.version}
          </span>
          <span className="zoom-Readout">
            Zoom: <strong>{zoomLevel}</strong> ({visibleBlocks.length}/{notes.blocks.length} blocks)
          </span>
        </div>

        <div className="notes-doc-actions">
          <button
            type="button"
            className="btn-secondary btn-xs"
            onClick={() => setShowAddBlock((v) => !v)}
          >
            <Plus size={13} />
            Add note block
          </button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() =>
              downloadFile(
                noteDocumentToMarkdown(notes),
                `${notes.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`,
                "text/markdown",
              )
            }
          >
            <Download size={13} />
            Markdown
          </button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() =>
              downloadFile(
                noteDocumentToHtml(notes),
                `${notes.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.html`,
                "text/html",
              )
            }
          >
            <FileCode2 size={13} />
            HTML
          </button>
        </div>
      </header>

      {showAddBlock && (
        <form className="add-block-composer" onSubmit={handleAddBlock}>
          <div className="composer-row">
            <label>
              Block type
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as NewBlockKind)}
              >
                <option value="explanation">Explanation</option>
                <option value="definition">Definition</option>
                <option value="equation">LaTeX Equation</option>
                <option value="warning">Warning / Caveat</option>
              </select>
            </label>

            {newKind !== "equation" ? (
              <label className="flex-1">
                {newKind === "definition" ? "Term" : "Heading / Title (optional)"}
                <input
                  type="text"
                  value={titleOrTerm}
                  onChange={(e) => setTitleOrTerm(e.target.value)}
                  placeholder={
                    newKind === "definition" ? "e.g., Lipschitz constant" : "Section title"
                  }
                  required={newKind === "definition"}
                />
              </label>
            ) : (
              <label className="flex-1">
                LaTeX expression
                <input
                  type="text"
                  value={latexInput}
                  onChange={(e) => setLatexInput(e.target.value)}
                  placeholder="\nabla f(x)"
                  required
                />
              </label>
            )}
          </div>

          {newKind === "equation" && latexInput.trim() && (
            <div className="equation-live-preview">
              <MathExpression latex={latexInput} />
            </div>
          )}

          <label>
            {newKind === "definition"
              ? "Definition"
              : newKind === "equation"
                ? "Explanation"
                : "Note content"}
            <textarea
              rows={2}
              value={bodyOrDef}
              onChange={(e) => setBodyOrDef(e.target.value)}
              placeholder="Write concise, evidence-linked notes…"
              required={newKind !== "equation"}
            />
          </label>

          <div className="composer-footer">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={linkCurrentTimestamp}
                onChange={(e) => setLinkCurrentTimestamp(e.target.checked)}
              />
              <span>Anchor to current audio position ({formatTimestamp(currentTimeMs)})</span>
            </label>
            <div className="composer-btns">
              <button
                type="button"
                className="btn-ghost btn-xs"
                onClick={() => setShowAddBlock(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary btn-xs" disabled={saving}>
                {saving ? "Saving…" : "Save block"}
              </button>
            </div>
          </div>
        </form>
      )}

      <p className="notes-overview">{notes.overview}</p>

      {notes.learningObjectives.length > 0 && (
        <section className="notes-objectives">
          <h3>Learning objectives</h3>
          <ul>
            {notes.learningObjectives.map((obj) => (
              <li key={obj}>{obj}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="notes-blocks-stack">
        {visibleBlocks.map((block) => (
          <NoteBlockCard
            key={block.id}
            block={block}
            clips={clips}
            zoomLevel={zoomLevel}
            isHighlighted={highlightedBlockId === block.id}
            onCitationClick={onCitationClick}
            onPlayClip={onPlayClip}
          />
        ))}
      </div>

      {notes.summary.length > 0 && (
        <section className="notes-summary-box">
          <h3>Key takeaways</h3>
          <ul>
            {notes.summary.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      )}

      {zoomLevel !== "summary" && notes.glossary.length > 0 && (
        <section className="notes-glossary">
          <h3>Glossary</h3>
          <dl>
            {notes.glossary.map((entry) => (
              <div key={entry.term} className="glossary-row">
                <dt>{entry.term}</dt>
                <dd>{entry.definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </article>
  );
}

function NoteBlockCard({
  block,
  clips,
  zoomLevel,
  isHighlighted,
  onCitationClick,
  onPlayClip,
}: {
  block: NoteBlock;
  clips: AudioClipManifest[];
  zoomLevel: SemanticZoomLevel;
  isHighlighted: boolean;
  onCitationClick: (citation: EvidenceReference) => void;
  onPlayClip: (clip: AudioClipManifest) => void;
}) {
  if (block.type === "heading") {
    return (
      <h2 id={`block-${block.id}`} className="note-section-heading">
        {block.text}
      </h2>
    );
  }

  return (
    <section
      id={`block-${block.id}`}
      className={`note-block-card type-${block.type} ${isHighlighted ? "highlighted" : ""}`}
    >
      {block.type === "definition" && (
        <div>
          <span className="block-kicker">Definition</span>
          <h4>{block.term}</h4>
          <p>{block.definition}</p>
        </div>
      )}

      {block.type === "explanation" && (
        <div>
          {block.title && <h4>{block.title}</h4>}
          <p>{block.text}</p>
        </div>
      )}

      {block.type === "equation" && (
        <div className="equation-block">
          <div className="equation-surface">
            <MathExpression latex={block.latex} />
          </div>
          <p>{block.explanation}</p>
        </div>
      )}

      {block.type === "example" && (
        <div>
          <span className="block-kicker">Worked Example</span>
          <h4>{block.title}</h4>
          <p>{block.body}</p>
          {block.steps.length > 0 && (
            <ol className="example-steps">
              {block.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </div>
      )}

      {block.type === "warning" && (
        <div className="warning-inner">
          <span className="block-kicker warning-kicker">Caveat & Misconception</span>
          <h4>{block.title}</h4>
          <p>{block.body}</p>
        </div>
      )}

      {block.type === "examCue" && (
        <div className="exam-cue-inner">
          <span className="block-kicker cue-kicker">
            {block.explicit ? "Explicit Instructor Emphasis" : "High-Salience Concept"}
          </span>
          <p>{block.body}</p>
        </div>
      )}

      {block.type === "diagram" && (
        <div>
          <span className="block-kicker">Concept Flow</span>
          <h4>{block.title}</h4>
          <MermaidFlowView mermaid={block.mermaid} alt={block.alt} />
        </div>
      )}

      {block.type === "code" && (
        <div>
          <span className="block-kicker">{block.language}</span>
          <pre className="note-code">
            <code>{block.code}</code>
          </pre>
          <p>{block.explanation}</p>
        </div>
      )}

      {block.type === "transcriptExcerpt" && (
        <blockquote className="verbatim-quote">
          <header>
            Verbatim audio quote · <strong>{block.speaker}</strong> at{" "}
            {formatTimestamp(block.startMs)}
          </header>
          <p>“{block.text}”</p>
        </blockquote>
      )}

      {block.type === "audioClip" && (
        <div className="inline-audio-clip">
          <div>
            <span className="block-kicker">Linked Audio Moment</span>
            <p>
              <strong>{block.caption}</strong>
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-xs"
            onClick={() => {
              const clip = clips.find((c) => c.id === block.clipId);
              if (clip) {
                onPlayClip(clip);
              } else if (block.citations[0]) {
                onCitationClick(block.citations[0]);
              }
            }}
          >
            <Play size={13} />
            Play clip
          </button>
        </div>
      )}

      {block.type === "reconstruction" && (
        <div className="reconstruction-callout" role="note">
          <div className="reconstruction-banner">
            <AlertTriangle size={15} />
            <span>
              SEMANTIC RECONSTRUCTION · {Math.round(block.confidence * 100)}% CONFIDENCE ·
              INFERRED MEANING (NEVER QUOTED AS LITERAL SPEECH)
            </span>
          </div>
          <p>{block.body}</p>
        </div>
      )}

      {block.citations.length > 0 && (
        <footer className="block-citations">
          {block.citations.map((citation) => (
            <button
              key={citation.id}
              type="button"
              className="citation-chip"
              onClick={() => onCitationClick(citation)}
              title="Seek audio and inspect source evidence"
            >
              <Volume2 size={12} />
              <span>{citation.label}</span>
              {zoomLevel === "deep" && citation.quote && (
                <em className="citation-quote-inline"> — “{citation.quote}”</em>
              )}
            </button>
          ))}
        </footer>
      )}
    </section>
  );
}

function MermaidFlowView({ mermaid, alt }: { mermaid: string; alt: string }) {
  const edges = useMemo(() => {
    const parsed: Array<{ from: string; to: string }> = [];
    const nodeLabels = new Map<string, string>();

    const parseToken = (raw: string): string => {
      const trimmed = raw.trim();
      const bracketMatch = trimmed.match(/^([A-Za-z0-9_-]+)\[(.+)\]$/);
      if (bracketMatch?.[1] && bracketMatch[2]) {
        const clean = bracketMatch[2].replace(/^["']|["']$/g, "");
        nodeLabels.set(bracketMatch[1], clean);
        return clean;
      }
      return nodeLabels.get(trimmed) ?? trimmed;
    };

    for (const line of mermaid.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("flowchart") || trimmed.startsWith("graph")) continue;
      const arrowParts = trimmed.split(/-->|->/);
      if (arrowParts.length >= 2) {
        for (let i = 0; i + 1 < arrowParts.length; i += 1) {
          parsed.push({
            from: parseToken(arrowParts[i]!),
            to: parseToken(arrowParts[i + 1]!),
          });
        }
      }
    }
    return parsed;
  }, [mermaid]);

  if (edges.length === 0) {
    return <p className="diagram-fallback">{alt}</p>;
  }

  return (
    <div className="flow-diagram" role="img" aria-label={alt}>
      {edges.map((edge, idx) => (
        <div key={`${edge.from}-${edge.to}-${idx}`} className="flow-edge-pill">
          <span className="flow-node">{edge.from}</span>
          <ArrowRight size={14} className="flow-arrow" />
          <span className="flow-node">{edge.to}</span>
        </div>
      ))}
    </div>
  );
}
