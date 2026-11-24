import type {
  NoteBlock,
  NoteDocument,
  SemanticZoomLevel,
} from "@note-kb/contracts";

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function renderInlineMarkdown(escaped: string): string {
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

export function filterBlocksForSemanticZoom(
  blocks: NoteBlock[],
  zoom: SemanticZoomLevel,
): NoteBlock[] {
  if (zoom === "deep") return blocks;
  if (zoom === "standard") {
    return blocks.filter((block) => block.type !== "transcriptExcerpt");
  }
  // summary zoom: keep structural headings, core definitions, key equations, warnings, exam cues, and reconstructions
  return blocks.filter((block) =>
    [
      "heading",
      "definition",
      "equation",
      "examCue",
      "warning",
      "reconstruction",
    ].includes(block.type),
  );
}

export function noteBlockToMarkdown(block: NoteBlock): string {
  switch (block.type) {
    case "heading":
      return `${"#".repeat(block.level)} ${block.text}`;
    case "explanation":
      return `${block.title ? `### ${block.title}\n\n` : ""}${block.text}`;
    case "definition":
      return `> **${block.term}.** ${block.definition}`;
    case "equation":
      return `$$\n${block.latex}\n$$\n\n${block.explanation}`;
    case "example":
      return `### ${block.title}\n\n${block.body}\n\n${block.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`;
    case "warning":
      return `> **${block.title}:** ${block.body}`;
    case "examCue":
      return `> **${block.explicit ? "Explicit exam cue" : "Inferred emphasis"}:** ${block.body}`;
    case "diagram":
      return `### ${block.title}\n\n\`\`\`mermaid\n${block.mermaid}\n\`\`\``;
    case "code":
      return `\`\`\`${block.language}\n${block.code}\n\`\`\`\n\n${block.explanation}`;
    case "transcriptExcerpt":
      return `> **${block.speaker}, ${formatTimestamp(block.startMs)}:** “${block.text}”`;
    case "audioClip":
      return `Audio clip: **${block.caption}** (\`${block.clipId}\`)`;
    case "reconstruction":
      return `> ⚠️ **Contextual reconstruction (${Math.round(block.confidence * 100)}% confidence — inferred meaning, not verbatim speech):** ${block.body}`;
  }
}

export function noteDocumentToMarkdown(document: NoteDocument): string {
  const objectives = document.learningObjectives
    .map((objective) => `- ${objective}`)
    .join("\n");
  const blocks = document.blocks.map(noteBlockToMarkdown).join("\n\n");
  const summary = document.summary.map((item) => `- ${item}`).join("\n");
  return `# ${document.title}

${document.overview}

## Learning objectives

${objectives}

${blocks}

## Summary

${summary}
`;
}

export function noteDocumentToHtml(document: NoteDocument): string {
  const body = document.blocks
    .map((block) => {
      const citations = block.citations
        .map(
          (citation) =>
            `<a href="#source-${escapeHtml(citation.id)}">${escapeHtml(citation.label)}</a>`,
        )
        .join(" · ");
      return `<section class="note-block note-block-${block.type}">
        ${markdownFragmentToHtml(noteBlockToMarkdown(block))}
        ${citations ? `<footer>${citations}</footer>` : ""}
      </section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(document.title)}</title>
  <style>
    body { font-family: Georgia, Cambria, serif; max-width: 780px; margin: 2rem auto; padding: 0 1.25rem; color: #16181d; line-height: 1.65; }
    .note-block { margin: 1.25rem 0; padding: 0.75rem 0; border-bottom: 1px solid #e6e8ec; }
    .note-block-reconstruction aside { background: #fffbeb; border-left: 3px solid #d97706; padding: 0.75rem 1rem; }
    aside { background: #f8fafc; border-left: 3px solid #334155; padding: 0.65rem 1rem; margin: 0.5rem 0; }
    pre { background: #0f172a; color: #f8fafc; padding: 0.85rem 1rem; border-radius: 6px; overflow-x: auto; }
    footer { font-family: system-ui, sans-serif; font-size: 0.8rem; color: #475569; margin-top: 0.5rem; }
  </style>
</head>
<body class="theme-${escapeHtml(document.theme)}">
  <main>
    <h1>${escapeHtml(document.title)}</h1>
    <p class="overview">${escapeHtml(document.overview)}</p>
    ${body}
  </main>
</body>
</html>`;
}

export function formatTimestamp(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function markdownFragmentToHtml(markdown: string): string {
  return markdown
    .split("\n\n")
    .map((paragraph) => {
      if (paragraph.startsWith("#### "))
        return `<h4>${renderInlineMarkdown(escapeHtml(paragraph.slice(5)))}</h4>`;
      if (paragraph.startsWith("### "))
        return `<h3>${renderInlineMarkdown(escapeHtml(paragraph.slice(4)))}</h3>`;
      if (paragraph.startsWith("## "))
        return `<h2>${renderInlineMarkdown(escapeHtml(paragraph.slice(3)))}</h2>`;
      if (paragraph.startsWith("# "))
        return `<h1>${renderInlineMarkdown(escapeHtml(paragraph.slice(2)))}</h1>`;
      if (paragraph.startsWith("> "))
        return `<aside>${renderInlineMarkdown(escapeHtml(paragraph.slice(2)))}</aside>`;
      if (paragraph.startsWith("$$\n") && paragraph.endsWith("\n$$"))
        return `<div class="math-display"><code>${escapeHtml(paragraph.slice(3, -3))}</code></div>`;
      if (paragraph.startsWith("```")) {
        const lines = paragraph.split("\n");
        const code = lines.slice(1, lines.at(-1) === "```" ? -1 : undefined).join("\n");
        return `<pre><code>${escapeHtml(code)}</code></pre>`;
      }
      if (/^\d+\.\s/.test(paragraph)) {
        const items = paragraph
          .split("\n")
          .map((line) => line.replace(/^\d+\.\s+/, ""))
          .map((item) => `<li>${renderInlineMarkdown(escapeHtml(item))}</li>`)
          .join("");
        return `<ol>${items}</ol>`;
      }
      return `<p>${renderInlineMarkdown(escapeHtml(paragraph))}</p>`;
    })
    .join("\n");
}
