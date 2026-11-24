# Implementation status

## Implemented

- Monorepo, strict contracts, semantic zoom note schema (`summary`, `standard`, `deep`), and Markdown/HTML exporters.
- Unified Next.js workspace (`WorkspaceShell`) combining multi-page stylus ink (`InkNotebook` with fixed aspect ratio, Cornell/ruled/grid/blank templates, stroke eraser, and click-to-seek audio timestamps), semantic notes (`SemanticNotesView`), 3-layer transcripts (`TranscriptInspector`), topological course concept graphs (`ConceptGraphView`), adaptive flashcards & exercises (`StudyPanel`), and grounded search (`GroundedQueryPanel`).
- Persistent local-first storage (`.data/workspace.json` + `.data/media/`) with HTTP `206 Partial Content` audio streaming, live `MediaRecorder` microphone capture, FFmpeg speech-interval detection and `.opus` clip slicing, `.vtt`/`.srt`/timestamped/plain-text transcript ingestion, stemmed BM25 + graph retrieval across all 7 query modes, and spaced-repetition mastery updates.
- Full PostgreSQL schema (`supabase/migrations/`), `vector(1024)` pgvector/full-text hybrid search, `ink_pages` table + RLS, adjacency graphs, provenance/version ledger, private storage buckets, and cleanup functions.
- Ordered workflow rules (`@note-kb/workflow`) plus a Temporal workflow and stage activity boundary.
- Python worker (`services/worker`) with provider adapters (`Soniox`, `OpenAI`, `Gemini`, `Voyage`, deterministic `1024`-dim `Demo`), non-interactive FFmpeg media inspection/normalization/clipping, professor-role scoring, reconstruction adjudication wired into `_recover_interruptions`, and full queue persistence across transcripts, revisions, reconstructions, note documents/blocks, flashcards, exercises, clips, and embeddings.
- TypeScript (`lint`, `typecheck`, `test`, `build`) and Python (`ruff`, `mypy`, `pytest`) suites passing end to end.

## Adapter work requiring credentials or representative data

- Cloud Pyannote/WhisperX diarization and narrow-window speech separation stem matching.
- Docling/OCR slide & whiteboard visual frame ingestion.
- Deterministic code/equation/chart validation sandboxes.
- PDF, DOCX, PPTX, XLSX, and Anki binary exporters.
- Production authentication UI, account recovery, and resumable large-file uploads.
- Expo mobile client and encrypted portable lecture bundles.

## Current non-production boundaries

- Without external API keys (`OPENAI_API_KEY`, `SONIOX_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `VOYAGE_API_KEY`, Supabase credentials), the workspace runs locally with deterministic/FFmpeg media pipelines and file-backed persistence.
- Acceptance targets in `docs/evaluation.md` require a representative, consented evaluation corpus before they can be claimed.
