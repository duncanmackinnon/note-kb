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
  ArrowRight,
  BookOpenCheck,
  Download,
  FileCode2,
  Info,
  Pencil,
  Play,
  Plus,
  Printer,
  Trash2,
  Volume2,
} from "lucide-react";
import { useId, useMemo, useState } from "react";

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
  const formId = useId();
  const [showAddBlock, setShowAddBlock] = useState(false);
  const [newKind, setNewKind] = useState<NewBlockKind>("explanation");
  const [titleOrTerm, setTitleOrTerm] = useState("");
  const [bodyOrDef, setBodyOrDef] = useState("");
  const [latexInput, setLatexInput] = useState("f(x_{k+1}) \\le f(x_k)");
  const [linkCurrentTimestamp, setLinkCurrentTimestamp] = useState(true);

  const [editingOverview, setEditingOverview] = useState(false);
  const [overviewDraft, setOverviewDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const visibleBlocks = useMemo(
    () => (notes ? filterBlocksForSemanticZoom(notes.blocks, zoomLevel) : []),
    [notes, zoomLevel],
  );

  async function persistNoteDocument(updatedDoc: NoteDocument): Promise<boolean> {
    setSaving(true);
    setNoteError(null);
    try {
      const res = await fetch(`/api/v1/lectures/${lectureId}/notes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedDoc),
      });
      const json = (await res.json()) as { data?: NoteDocument; error?: string };
      if (!res.ok || !json.data) {
        setNoteError(json.error ?? "Unable to save note changes.");
        return false;
      }
      onNotesSaved(json.data);
      return true;
    } finally {
      setSaving(false);
    }
  }

  if (!notes) {
    return (
      <div className="empty-panel-state">
        <BookOpenCheck size={28} aria-hidden="true" />
        <h2>No structured notes generated yet</h2>
        <p>
          Upload or record lecture audio, live speech dictation, or a VTT/SRT/text transcript in the
          source bar above, then run processing to build cited semantic notes.
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={isProcessing}
          onClick={onTriggerProcess}
        >
          <Play size={15} aria-hidden="true" />
          <span>{isProcessing ? "Processing lecture..." : "Process lecture now"}</span>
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

    const ok = await persistNoteDocument({
      ...notes,
      blocks: [...notes.blocks, block],
    });
    if (ok) {
      setTitleOrTerm("");
      setBodyOrDef("");
      setShowAddBlock(false);
    }
  }

  async function handleUpdateBlock(updatedBlock: NoteBlock) {
    if (!notes) return;
    await persistNoteDocument({
      ...notes,
      blocks: notes.blocks.map((block) => (block.id === updatedBlock.id ? updatedBlock : block)),
    });
  }

  async function handleDeleteBlock(blockId: string) {
    if (!notes) return;
    await persistNoteDocument({
      ...notes,
      blocks: notes.blocks.filter((block) => block.id !== blockId),
    });
  }

  async function handleSaveOverview(e: React.FormEvent) {
    e.preventDefault();
    if (!notes || !overviewDraft.trim()) return;
    const ok = await persistNoteDocument({
      ...notes,
      overview: overviewDraft.trim(),
    });
    if (ok) {
      setEditingOverview(false);
    }
  }

  const startsWithHeadingBlock = visibleBlocks[0]?.type === "heading";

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
            <Plus size={13} aria-hidden="true" />
            <span>Add note block</span>
          </button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() => {
              setOverviewDraft(notes.overview);
              setEditingOverview((v) => !v);
            }}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>Edit overview</span>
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
            <Download size={13} aria-hidden="true" />
            <span>Markdown</span>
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
            <FileCode2 size={13} aria-hidden="true" />
            <span>HTML</span>
          </button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() => window.print()}
          >
            <Printer size={13} aria-hidden="true" />
            <span>Print / PDF</span>
          </button>
        </div>
      </header>

      {noteError && (
        <div className="error-banner" role="alert">
          {noteError}
        </div>
      )}

      {showAddBlock && (
        <form className="add-block-composer" onSubmit={(e) => void handleAddBlock(e)}>
          <div className="composer-row">
            <label className="field-label" htmlFor={`${formId}-kind`}>
              <span>Block type</span>
              <select
                id={`${formId}-kind`}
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
              <label className="field-label flex-1" htmlFor={`${formId}-title`}>
                <span>{newKind === "definition" ? "Term" : "Heading / Title (optional)"}</span>
                <input
                  id={`${formId}-title`}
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
              <label className="field-label flex-1" htmlFor={`${formId}-latex`}>
                <span>LaTeX expression</span>
                <input
                  id={`${formId}-latex`}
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

          <label className="field-label" htmlFor={`${formId}-body`}>
            <span>
              {newKind === "definition"
                ? "Definition"
                : newKind === "equation"
                  ? "Explanation"
                  : "Note content"}
            </span>
            <textarea
              id={`${formId}-body`}
              rows={2}
              value={bodyOrDef}
              onChange={(e) => setBodyOrDef(e.target.value)}
              placeholder="Write concise, evidence-linked notes..."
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
                {saving ? "Saving..." : "Save block"}
              </button>
            </div>
          </div>
        </form>
      )}

      {editingOverview ? (
        <form className="add-block-composer" onSubmit={(e) => void handleSaveOverview(e)}>
          <label className="field-label" htmlFor={`${formId}-overview`}>
            <span>Lecture overview</span>
            <textarea
              id={`${formId}-overview`}
              rows={3}
              value={overviewDraft}
              onChange={(e) => setOverviewDraft(e.target.value)}
              required
            />
          </label>
          <div className="composer-footer">
            <span className="muted-meta">Updates the note overview saved to your workspace</span>
            <div className="composer-btns">
              <button
                type="button"
                className="btn-ghost btn-xs"
                onClick={() => setEditingOverview(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary btn-xs" disabled={saving}>
                {saving ? "Saving..." : "Save overview"}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="notes-overview-wrap">
          <p className="notes-overview">{notes.overview}</p>
        </div>
      )}

      {notes.learningObjectives.length > 0 && (
        <section className="notes-objectives">
          <h2>Learning objectives</h2>
          <ul>
            {notes.learningObjectives.map((obj) => (
              <li key={obj}>{obj}</li>
            ))}
          </ul>
        </section>
      )}

      {!startsWithHeadingBlock && visibleBlocks.length > 0 && (
        <h2 className="sr-only">Lecture note blocks</h2>
      )}

      <div className="notes-blocks-stack">
        {visibleBlocks.map((block) => (
          <NoteBlockCard
            key={block.id}
            block={block}
            clips={clips}
            zoomLevel={zoomLevel}
            isHighlighted={highlightedBlockId === block.id}
            saving={saving}
            onCitationClick={onCitationClick}
            onPlayClip={onPlayClip}
            onUpdateBlock={handleUpdateBlock}
            onDeleteBlock={handleDeleteBlock}
          />
        ))}
      </div>

      {notes.summary.length > 0 && (
        <section className="notes-summary-box">
          <h2>Key takeaways</h2>
          <ul>
            {notes.summary.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      )}

      {zoomLevel !== "summary" && notes.glossary.length > 0 && (
        <section className="notes-glossary">
          <h2>Glossary</h2>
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

function getEditableFields(block: NoteBlock): {
  titleLabel: string | null;
  titleValue: string;
  bodyLabel: string;
  bodyValue: string;
} {
  switch (block.type) {
    case "heading":
      return { titleLabel: null, titleValue: "", bodyLabel: "Heading text", bodyValue: block.text };
    case "definition":
      return {
        titleLabel: "Term",
        titleValue: block.term,
        bodyLabel: "Definition",
        bodyValue: block.definition,
      };
    case "explanation":
      return {
        titleLabel: "Heading (optional)",
        titleValue: block.title ?? "",
        bodyLabel: "Explanation",
        bodyValue: block.text,
      };
    case "equation":
      return {
        titleLabel: "LaTeX expression",
        titleValue: block.latex,
        bodyLabel: "Explanation",
        bodyValue: block.explanation,
      };
    case "example":
      return {
        titleLabel: "Example title",
        titleValue: block.title,
        bodyLabel: "Description",
        bodyValue: block.body,
      };
    case "warning":
      return {
        titleLabel: "Warning title",
        titleValue: block.title,
        bodyLabel: "Warning details",
        bodyValue: block.body,
      };
    case "examCue":
      return { titleLabel: null, titleValue: "", bodyLabel: "Cue summary", bodyValue: block.body };
    case "code":
      return {
        titleLabel: "Code snippet",
        titleValue: block.code,
        bodyLabel: "Explanation",
        bodyValue: block.explanation,
      };
    case "transcriptExcerpt":
      return { titleLabel: null, titleValue: "", bodyLabel: "Excerpt text", bodyValue: block.text };
    case "reconstruction":
      return { titleLabel: null, titleValue: "", bodyLabel: "Reconstruction text", bodyValue: block.body };
    case "audioClip":
      return { titleLabel: null, titleValue: "", bodyLabel: "Clip caption", bodyValue: block.caption };
    case "diagram":
      return {
        titleLabel: "Diagram title",
        titleValue: block.title,
        bodyLabel: "Accessible description",
        bodyValue: block.alt,
      };
  }
}

function applyEditableFields(block: NoteBlock, titleValue: string, bodyValue: string): NoteBlock {
  const cleanTitle = titleValue.trim();
  const cleanBody = bodyValue.trim();
  switch (block.type) {
    case "heading":
      return { ...block, text: cleanBody || block.text };
    case "definition":
      return {
        ...block,
        term: cleanTitle || block.term,
        definition: cleanBody || block.definition,
      };
    case "explanation":
      return {
        ...block,
        ...(cleanTitle ? { title: cleanTitle } : {}),
        text: cleanBody || block.text,
      };
    case "equation":
      return {
        ...block,
        latex: cleanTitle || block.latex,
        explanation: cleanBody || block.explanation,
      };
    case "example":
      return {
        ...block,
        title: cleanTitle || block.title,
        body: cleanBody || block.body,
      };
    case "warning":
      return {
        ...block,
        title: cleanTitle || block.title,
        body: cleanBody || block.body,
      };
    case "examCue":
      return { ...block, body: cleanBody || block.body };
    case "code":
      return {
        ...block,
        code: cleanTitle || block.code,
        explanation: cleanBody || block.explanation,
      };
    case "transcriptExcerpt":
      return { ...block, text: cleanBody || block.text };
    case "reconstruction":
      return { ...block, body: cleanBody || block.body };
    case "audioClip":
      return { ...block, caption: cleanBody || block.caption };
    case "diagram":
      return {
        ...block,
        title: cleanTitle || block.title,
        alt: cleanBody || block.alt,
      };
  }
}

function NoteBlockCard({
  block,
  clips,
  zoomLevel,
  isHighlighted,
  saving,
  onCitationClick,
  onPlayClip,
  onUpdateBlock,
  onDeleteBlock,
}: {
  block: NoteBlock;
  clips: AudioClipManifest[];
  zoomLevel: SemanticZoomLevel;
  isHighlighted: boolean;
  saving: boolean;
  onCitationClick: (citation: EvidenceReference) => void;
  onPlayClip: (clip: AudioClipManifest) => void;
  onUpdateBlock: (updated: NoteBlock) => Promise<void>;
  onDeleteBlock: (blockId: string) => Promise<void>;
}) {
  const editFormId = useId();
  const [editing, setEditing] = useState(false);
  const initialFields = getEditableFields(block);
  const [titleDraft, setTitleDraft] = useState(initialFields.titleValue);
  const [bodyDraft, setBodyDraft] = useState(initialFields.bodyValue);

  function startEdit() {
    const fields = getEditableFields(block);
    setTitleDraft(fields.titleValue);
    setBodyDraft(fields.bodyValue);
    setEditing(true);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!bodyDraft.trim()) return;
    await onUpdateBlock(applyEditableFields(block, titleDraft, bodyDraft));
    setEditing(false);
  }

  if (block.type === "heading") {
    return (
      <div id={`block-${block.id}`} className="note-block-top">
        {editing ? (
          <form className="transcript-edit-form flex-1" onSubmit={(e) => void saveEdit(e)}>
            <label className="field-label" htmlFor={`${editFormId}-heading`}>
              <span>Heading text</span>
              <input
                id={`${editFormId}-heading`}
                type="text"
                value={bodyDraft}
                onChange={(e) => setBodyDraft(e.target.value)}
                required
              />
            </label>
            <div className="composer-btns">
              <button type="button" className="btn-ghost btn-xs" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary btn-xs" disabled={saving}>
                Save
              </button>
            </div>
          </form>
        ) : (
          <h2 className="note-section-heading">{block.text}</h2>
        )}
        {!editing && (
          <div className="note-block-actions">
            <button
              type="button"
              className="icon-btn-subtle"
              aria-label={`Edit heading ${block.text}`}
              onClick={startEdit}
            >
              <Pencil size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn-subtle"
              aria-label={`Delete heading ${block.text}`}
              disabled={saving}
              onClick={() => void onDeleteBlock(block.id)}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    );
  }

  const kickerLabel =
    block.type === "warning"
      ? "Caveat & Misconception"
      : block.type === "examCue"
        ? block.explicit
          ? "Explicit Instructor Emphasis"
          : "High-Salience Concept"
        : block.type === "code"
          ? block.language
          : block.type;
  const kickerClass =
    block.type === "warning"
      ? "block-kicker warning-kicker"
      : block.type === "examCue"
        ? "block-kicker cue-kicker"
        : "block-kicker";

  return (
    <section
      id={`block-${block.id}`}
      className={`note-block-card type-${block.type} ${isHighlighted ? "highlighted" : ""}`}
    >
      <div className="note-block-top">
        <span className={kickerClass}>{kickerLabel}</span>
        <div className="note-block-actions">
          <button
            type="button"
            className="icon-btn-subtle"
            aria-label="Edit note block"
            onClick={editing ? () => setEditing(false) : startEdit}
          >
            <Pencil size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn-subtle"
            aria-label="Delete note block"
            disabled={saving}
            onClick={() => void onDeleteBlock(block.id)}
          >
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {editing ? (
        <form className="transcript-edit-form" onSubmit={(e) => void saveEdit(e)}>
          {initialFields.titleLabel && (
            <label className="field-label" htmlFor={`${editFormId}-title`}>
              <span>{initialFields.titleLabel}</span>
              <input
                id={`${editFormId}-title`}
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
              />
            </label>
          )}
          <label className="field-label" htmlFor={`${editFormId}-body`}>
            <span>{initialFields.bodyLabel}</span>
            <textarea
              id={`${editFormId}-body`}
              rows={3}
              value={bodyDraft}
              onChange={(e) => setBodyDraft(e.target.value)}
              required
            />
          </label>
          <div className="composer-btns">
            <button type="button" className="btn-ghost btn-xs" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary btn-xs" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      ) : (
        <>
          {block.type === "definition" && (
            <div>
              <h3>{block.term}</h3>
              <p>{block.definition}</p>
            </div>
          )}

          {block.type === "explanation" && (
            <div>
              {block.title && <h3>{block.title}</h3>}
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
              <h3>{block.title}</h3>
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
              <h3>{block.title}</h3>
              <p>{block.body}</p>
            </div>
          )}

          {block.type === "examCue" && (
            <div className="exam-cue-inner">
              <p>{block.body}</p>
            </div>
          )}

          {block.type === "diagram" && (
            <div>
              <h3>{block.title}</h3>
              <MermaidFlowView mermaid={block.mermaid} alt={block.alt} />
            </div>
          )}

          {block.type === "code" && (
            <div>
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
                <Play size={13} aria-hidden="true" />
                <span>Play clip</span>
              </button>
            </div>
          )}

          {block.type === "reconstruction" && (
            <div className="reconstruction-callout" role="note">
              <div className="reconstruction-banner">
                <Info size={15} aria-hidden="true" />
                <span>
                  Semantic reconstruction ({Math.round(block.confidence * 100)}% confidence): inferred
                  synthesis, never quoted as literal speech.
                </span>
              </div>
              <p>{block.body}</p>
            </div>
          )}
        </>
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
              <Volume2 size={12} aria-hidden="true" />
              <span>{citation.label}</span>
              {zoomLevel === "deep" && citation.quote && (
                <em className="citation-quote-inline">: “{citation.quote}”</em>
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
          <ArrowRight size={14} className="flow-arrow" aria-hidden="true" />
          <span className="flow-node">{edge.to}</span>
        </div>
      ))}
    </div>
  );
}
