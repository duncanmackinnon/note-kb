# Implementation status

## Implemented

- Monorepo, strict Zod contracts, semantic zoom note schema (`summary`, `standard`, `deep`), Markdown/HTML exporters, and print stylesheet.
- Unified Next.js workspace (`WorkspaceShell`) with Archival Fieldbook light and dark themes (`DESIGN.md`), keyboard navigation, skip link, mobile drawer, and native modal account dialog combining multi-page stylus ink (`InkNotebook` with responsive aspect ratio, Cornell/ruled/grid/blank templates, stroke eraser, and click-to-seek audio timestamps), inline editable semantic notes (`SemanticNotesView`), 3-layer transcripts with inline turn editing (`TranscriptInspector`), keyboard-accessible course concept graphs (`ConceptGraphView`), custom flashcards & spaced-repetition exercises (`StudyPanel`), and grounded search (`GroundedQueryPanel`).
- Multi-tenant session and account persistence: HTTP-only HMAC-signed session cookie (`nkb_session`), `scrypt` password accounts (`/api/v1/auth/*`), isolated Neon Postgres cloud tables (`nkb_users`, `nkb_workspaces`, `nkb_courses`, `nkb_lectures`, `nkb_ink_pages`, `nkb_course_knowledge`, `nkb_mastery`, `nkb_study_events`), Vercel Blob client & server media uploads (`/api/v1/lectures/[lectureId]/uploads*`), one-click synthetic sample lecture loading (`ML 230` via `/api/v1/workspace/sample`), and local-dev atomic workspace storage fallback.
- Real capture & processing pipeline: `MediaRecorder` microphone capture paired with browser `SpeechRecognition` live dictation, `.vtt`/`.srt`/timestamped/plain-text ingestion without placeholder segment fabrication, FFmpeg speech-interval detection and `.opus` clip slicing, optional AI SDK ASR + structured note/query enhancement when provider credentials are active, and stemmed BM25 + graph retrieval across all 7 query modes.
- Full Supabase/PostgreSQL migration schema (`supabase/migrations/`), ordered workflow rules (`@note-kb/workflow`), and Python worker (`services/worker`) with provider adapters (`Soniox`, `OpenAI`, `Gemini`, `Voyage`, `Demo`), FFmpeg normalization/clipping, professor-role scoring, and reconstruction adjudication.
- TypeScript (`lint`, `typecheck`, `test`, `build`) and Python (`ruff`, `mypy`, `pytest`) suites passing end to end.

## Adapter work requiring additional infrastructure

- Cloud Pyannote/WhisperX diarization and narrow-window speech separation stem matching.
- Docling/OCR slide & whiteboard visual frame ingestion.
- Deterministic code/equation/chart validation sandboxes.
- Binary PPTX, DOCX, XLSX, and Anki package exporters.
- Expo mobile client and encrypted portable lecture bundles.

## Current external dependency boundaries

- In deployments where AI Gateway or external ASR provider keys (`OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`) do not have active billing credits, live browser dictation and uploaded `.vtt`/`.srt`/`.txt`/pasted transcripts generate notes, graphs, flashcards, and citations deterministically without placeholder speech fabrication.
- Acceptance targets in `docs/evaluation.md` require a representative, consented evaluation corpus before they can be claimed.
