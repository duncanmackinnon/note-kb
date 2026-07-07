import type { NoteBlock, NoteDocument } from "@note-kb/contracts";

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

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
      return `🎧 **Audio:** ${block.caption} (\`${block.clipId}\`)`;
    case "reconstruction":
      return `> ⚠️ **Contextual reconstruction (${Math.round(block.confidence * 100)}% confidence):** ${block.body}`;
  }
}

export function noteDocumentToMarkdown(document: NoteDocument): string {
  const objectives = document.learningObjectives.map((objective) => `- ${objective}`).join("\n");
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
        .map((citation) => `<a href="#source-${escapeHtml(citation.id)}">${escapeHtml(citation.label)}</a>`)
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
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function markdownFragmentToHtml(markdown: string): string {
  return markdown
    .split("\n\n")
    .map((paragraph) => {
      if (paragraph.startsWith("#### ")) return `<h4>${escapeHtml(paragraph.slice(5))}</h4>`;
      if (paragraph.startsWith("### ")) return `<h3>${escapeHtml(paragraph.slice(4))}</h3>`;
      if (paragraph.startsWith("## ")) return `<h2>${escapeHtml(paragraph.slice(3))}</h2>`;
      if (paragraph.startsWith("# ")) return `<h1>${escapeHtml(paragraph.slice(2))}</h1>`;
      if (paragraph.startsWith("> ")) return `<aside>${escapeHtml(paragraph.slice(2))}</aside>`;
      if (paragraph.startsWith("```")) return `<pre><code>${escapeHtml(paragraph)}</code></pre>`;
      return `<p>${escapeHtml(paragraph)}</p>`;
    })
    .join("\n");
}
