# Setup & Cloud Deployment Guide

This guide covers running Note KB locally and configuring optional cloud persistence, AI enhancement, and background worker services.

## 1. Local Development (Zero Configuration)

Prerequisites:
- Node.js 24+ with Corepack (`pnpm` 10 is pinned via `packageManager`)
- Optional: `ffmpeg` / `ffprobe` on `PATH` for audio duration probing and `.opus` clip slicing
- Optional: Python 3.12+ and `uv` for the background worker (`services/worker`)

```powershell
corepack enable
corepack pnpm install
corepack pnpm dev
```

Open `http://localhost:3000`. Without `DATABASE_URL` or `BLOB_READ_WRITE_TOKEN`, the web app persists workspaces atomically under `.data/` (or `NOTE_KB_DATA_DIR` when set).

If testing from another device on your local network (such as a tablet with a stylus), set `ALLOWED_DEV_ORIGINS` in `.env.local` (for example, `ALLOWED_DEV_ORIGINS=192.168.1.50`).

## 2. Cloud Web Deployment (Vercel + Neon Postgres + Vercel Blob)

To run Note KB in multi-tenant cloud mode:

1. **Postgres (`DATABASE_URL`)**: Provision a Neon Postgres database (or compatible serverless PostgreSQL instance). On first request, Note KB initializes the `nkb_*` application tables (`nkb_users`, `nkb_workspaces`, `nkb_courses`, `nkb_lectures`, `nkb_ink_pages`, `nkb_course_knowledge`, `nkb_mastery`, `nkb_study_events`).
2. **Object Storage (`BLOB_READ_WRITE_TOKEN`)**: Create a Vercel Blob store and link its read/write token. Uploads are scoped under `/workspaces/<workspaceId>/<lectureId>/`.
3. **Session Signing (`NOTE_KB_SESSION_SECRET`)**: Generate a high-entropy random secret (at least 32 bytes):
   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
   `NOTE_KB_SESSION_SECRET` is required when `NODE_ENV=production`; the app fails closed if it is unset.
4. **Optional AI & Transcription Providers**:
   - `AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN`: Enables Vercel AI SDK transcription and structured note/query synthesis.
   - `OPENAI_API_KEY`: Direct Whisper audio transcription fallback.
   - `GOOGLE_GENERATIVE_AI_API_KEY`: Direct Gemini audio transcription fallback.
   - When no AI keys are configured, Note KB processes `.vtt`, `.srt`, `.txt`, pasted transcripts, and live browser dictation deterministically without fabricating speech.

## 3. Optional Background Worker (`services/worker`)

The Python worker provides durable queue processing, FFmpeg audio normalization, provider routing (`Soniox`, `OpenAI`, `Gemini`, `Voyage`, `Demo`), and optional Temporal / Modal orchestration.

```powershell
uv sync --project services/worker --extra dev
uv run --directory services/worker note-kb-worker doctor
```

Configure worker secrets only in server environments or an ignored local `.env` / `services/worker/.env` file, never in `NEXT_PUBLIC_*` variables:

- `DATABASE_URL`: PostgreSQL connection string for the `pgmq` worker (`asyncpg`).
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`: Server-only Supabase Storage and database administration.
- `SONIOX_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `VOYAGE_API_KEY`: Enabled only when the matching provider selector is configured away from `demo`.
- `TEMPORAL_ADDRESS`, `TEMPORAL_NAMESPACE`, `TEMPORAL_API_KEY`, `TEMPORAL_TLS`: See [Temporal Cloud setup](./temporal-setup.md).
- `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`: Optional cloud FFmpeg/burst media compute (`services/worker/src/note_kb_worker/cloud_app.py`).

## 4. Secret Handling Rules

- Never commit `.env`, `.env.local`, API keys, database URLs, or service tokens.
- Never prefix server secrets (`DATABASE_URL`, `NOTE_KB_SESSION_SECRET`, `BLOB_READ_WRITE_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, or AI provider keys) with `NEXT_PUBLIC_`.
- Use synthetic or consented fixtures before enabling third-party speech/LLM providers on real audio.
