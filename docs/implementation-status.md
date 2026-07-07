# Implementation status

## Implemented

- Monorepo, strict contracts, note schema, and theme-aware renderer.
- Advanced PWA workspace demonstrating transcript layers, relevant-question
  preservation, side-conversation collapse, reconstruction inspection, citations,
  clips, concept graph, mastery, study planning, and grounded query modes.
- Browser-local clip manifest persistence through IndexedDB.
- Full initial PostgreSQL schema, pgvector/full-text hybrid search, adjacency
  graphs, provenance/version ledger, RLS, private buckets, and cleanup functions,
  deployed to the `lattice-dev` Supabase project.
- Supabase SSR browser/server clients, Next.js session-refresh proxy, hosted
  Auth configuration synchronization, and a live PostgREST/RLS smoke-test route.
- A development-only Supabase Auth bootstrap, real workspace/course/lecture
  dashboard, private Storage uploads, processing queue submission, stage status,
  and persisted transcript previews with `DEMO_MODE=false`.
- KaTeX rendering for equation note blocks, including accessible MathML output.
- Ordered workflow rules plus a Temporal workflow and stage activity boundary.
- Python provider protocols, demo providers, cloud FFmpeg function, lightweight
  Temporal worker container, professor-role scoring, focused-turn policy,
  reconstruction adjudication, and cost router.
- TypeScript and Python tests and CI.

## Adapter work requiring credentials or representative data

- Production ASR providers and lecture-specific vocabulary adaptation.
- Cloud Pyannote/WhisperX diarization and alignment.
- Narrow-window cloud speech separation and professor stem matching.
- Docling/OCR ingestion and visual timeline alignment.
- Production embeddings/reranking and database-backed query composition.
- Model-backed note, graph, exercise, and flashcard generation.
- Deterministic code/equation/chart validation sandboxes.
- PDF, DOCX, PPTX, XLSX, and Anki exporters.
- Production authentication UI, account recovery, and resumable large-file uploads.
- Expo mobile client and encrypted portable lecture bundles.

These are isolated extension points rather than changes to the evidence model,
public contracts, workflow order, or storage architecture.

## Current non-production boundaries

- The polished lecture note workspace remains available as deterministic sample
  data in demo mode. Live development mode currently uses a purpose-built
  operations dashboard while generated notes and study artifacts are being
  connected to the full workspace renderer.
- OpenAI generation requires API project quota. Soniox transcription and
  diarization persist successfully even when a later OpenAI stage fails.
- Acceptance targets require a representative, consented evaluation corpus
  before they can be claimed.
