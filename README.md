# Note KB

A lecture notebook for students: record or upload a lecture, take notes or write with a stylus, and every note, transcript line and pen stroke stays linked to the moment in the audio. Ask & Cite answers questions with clickable citations from the lecture and won't guess when the lecture doesn't say.

**Live demo:** [note-kb.vercel.app](https://note-kb.vercel.app/). Press **Load sample lecture** to explore a full example without an account.

![Note KB showing a lecture with stylus notes and evidence-grounded notes side by side](docs/images/workspace.png)

Note KB is an evidence-grounded lecture and handwritten-note workspace. It connects stylus handwriting, speaker-attributed audio, live browser speech dictation, three-layer transcripts, semantic notes, course prerequisite graphs, grounded search, and private spaced-repetition mastery in a persistent workspace.

## Core capabilities

- **Instant Private Workspace + Optional Account Sync**: Every browser receives an isolated workspace via an HTTP-only HMAC-signed session cookie (`nkb_session`) backed by Neon Postgres and Vercel Blob in production (or atomic JSON + local media storage during local development). Optional email/password sign-up and sign-in claim guest work and sync across devices, and a one-click `Load sample lecture` action lets visitors explore a complete annotated synthetic lecture (`ML 230`) with synthesized audio at any time.
- **Synchronized Stylus + Audio + Live Dictation**: Write on multi-page Cornell, ruled, dot-grid, or blank sheets with pressure-sensitive smooth ink while recording microphone audio (`MediaRecorder`), capturing live `SpeechRecognition` transcript turns where supported, or playing back lecture audio. Strokes drawn during active audio are automatically timestamped and clickable for instant audio seek.
- **Strict Epistemic Separation**:
  - **Raw Evidence**: Immutable verbatim ASR turns with acoustic confidence scores.
  - **Corrected**: Ledgered terminology, speaker, and punctuation edits (`transcript_revisions`) with inline diff inspection and inline turn editing.
  - **Professor-Focused**: Collapses off-topic side talk while keeping instructional context inspectable.
  - **Obscured Audio Reconstructions**: Flagged explicitly as `SEMANTIC_RECONSTRUCTION` or `UNRECOVERABLE`, never merged into verbatim speech or rendered as quotes.
- **Semantic Zoom & Editable Structured Notes**: Switch between `Summary`, `Standard`, and `Deep Evidence` views across definitions, KaTeX equations, concept flow diagrams, caveats, instructor exam cues, and inline editable/deletable blocks, with Markdown, HTML, and Print/PDF export.
- **Course Knowledge Graph vs. Private Mastery**: Topological course concept graphs remain objective and course-scoped, while student recall ratings (`Again` / `Hard` / `Good` / `Easy`) and custom flashcards update a private mastery and prerequisite-gap schedule.
- **Grounded Search & Citations**: Seven retrieval modes (`explain`, `evidence`, `find_moment`, `reconstruction`, `compare`, `synthesis`, `study_coach`) backed by stemmed BM25 + timestamp + concept-graph retrieval with optional Vercel AI SDK synthesis and clickable audio citations.

## Run the web workspace

Prerequisites: Node.js 24 with Corepack (pins `pnpm` 10). Installing `ffmpeg` on `PATH` enables local audio duration inspection, silence-interval segmentation, and `.opus` clip slicing.

```powershell
corepack enable
corepack pnpm install
corepack pnpm dev
```

Open `http://localhost:3000`. No `.env` file or API keys are required for local development. For cloud production deployment, configure `DATABASE_URL` (Neon Postgres), `BLOB_READ_WRITE_TOKEN` (Vercel Blob), `NOTE_KB_SESSION_SECRET`, and optional ASR/LLM credentials (`OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN`).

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

- [Design system specification](DESIGN.md)
- [Architecture](docs/architecture.md)
- [Setup & cloud deployment guide](docs/setup.md)
- [Temporal Cloud setup](docs/temporal-setup.md)
- [Evaluation and release gates](docs/evaluation.md)
- [Implementation status](docs/implementation-status.md)
- [Security policy](SECURITY.md)

## Safety boundary

`SEMANTIC_RECONSTRUCTION` is never rendered as a quote or silently merged into the evidence transcript. No synthetic replacement audio or placeholder speech segments are ever fabricated.

## License

Released under the [MIT License](LICENSE).
