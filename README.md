# Note KB

Note KB is an evidence-grounded lecture and handwritten-note workspace. It connects stylus handwriting, speaker-attributed audio, three-layer transcripts, semantic notes, course prerequisite graphs, grounded search, and private spaced-repetition mastery in a single persistent notebook.

## Core capabilities

- **Synchronized Stylus + Audio Capture**: Write on multi-page Cornell, ruled, dot-grid, or blank sheets with pressure-sensitive smooth ink while recording live microphone audio (`MediaRecorder`) or playing back lecture audio. Strokes drawn during active audio are automatically timestamped and clickable for instant audio seek.
- **Strict Epistemic Separation**:
  - **Raw Evidence**: Immutable verbatim ASR turns with acoustic confidence scores.
  - **Corrected**: Ledgered terminology and punctuation fixes (`transcript_revisions`) with inline diff inspection.
  - **Professor-Focused**: Collapses off-topic side talk while keeping instructional context inspectable.
  - **Obscured Audio Reconstructions**: Flagged explicitly as `SEMANTIC_RECONSTRUCTION` or `UNRECOVERABLE`—never merged into verbatim speech or rendered as quotes.
- **Semantic Zoom & Structured Notes**: Switch between `Summary`, `Standard`, and `Deep Evidence` views across definitions, KaTeX equations, concept flow diagrams, caveats, instructor exam cues, and student-authored blocks, with Markdown and HTML export.
- **Course Knowledge Graph vs. Private Mastery**: Topological course concept graphs remain objective and course-scoped, while student recall ratings (`Again` / `Hard` / `Good` / `Easy`) update a private mastery and prerequisite-gap schedule.
- **Grounded Search & Citations**: Seven retrieval modes (`explain`, `evidence`, `find_moment`, `reconstruction`, `compare`, `synthesis`, `study_coach`) backed by stemmed BM25 + timestamp + concept-graph retrieval with clickable audio citations.
- **Local-First + Cloud-Ready Persistence**: Works out of the box with zero external API keys using an atomic file-backed workspace store (`.data/workspace.json` + `.data/media/`) and local FFmpeg media inspection/slicing, while supporting Supabase Postgres/pgvector (`vector(1024)`), Storage, and the Python worker pipeline (`Soniox`, `OpenAI`, `Gemini`, `Voyage`).

## Run the web workspace

Prerequisites: Node.js 24 with Corepack (pins `pnpm` 10). Installing `ffmpeg` on `PATH` enables local audio duration inspection, silence-interval segmentation, and `.opus` clip slicing.

```powershell
corepack enable
corepack pnpm install
corepack pnpm dev
```

Open `http://localhost:3000`. No `.env` file or API keys are required for persistent local mode. To connect Supabase Cloud or external model providers (`OPENAI_API_KEY`, `SONIOX_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `VOYAGE_API_KEY`), copy `.env.example` to `.env.local`.

## Run checks

TypeScript workspace (`@note-kb/contracts`, `@note-kb/note-schema`, `@note-kb/workflow`, `@note-kb/web`):

```powershell
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
```

Python worker (`services/worker`, requires Python 3.12+ and `uv`):

```powershell
uv sync --project services/worker --extra dev
uv run --directory services/worker ruff check .
uv run --directory services/worker mypy src tests
uv run --directory services/worker pytest
```

## Documentation

- [Architecture](docs/architecture.md)
- [External accounts and credentials setup](docs/setup.md)
- [Temporal Cloud setup](docs/temporal-setup.md)
- [Evaluation and release gates](docs/evaluation.md)
- [Implementation status](docs/implementation-status.md)

## Safety boundary

`SEMANTIC_RECONSTRUCTION` is never rendered as a quote or silently merged into the evidence transcript. No synthetic replacement audio is generated.
