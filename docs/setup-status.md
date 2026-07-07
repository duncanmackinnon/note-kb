# Setup status

Last verified: June 21, 2026.

## Supabase development project

Completed and verified:

- Hosted project `lattice-dev` exists in `ca-central-1`.
- Supabase CLI 2.107.0 is pinned in the repository, authenticated, and linked
  to project `fszoesmasryrwqrpevgz`.
- All six repository migrations are applied remotely:
  initial schema, cleanup functions, RLS hardening, processing queue, and the
  read-only `todos` integration check, plus the Voyage 1024-dimensional vector
  migration.
- `pgcrypto`, `vector`, `pg_trgm`, and `pgmq` are declared by the applied
  schema.
- The private Storage buckets exist:
  `raw-audio-temp`, `derived-audio-temp`, `course-materials`, and `exports`.
- Hosted Auth configuration is synchronized from `supabase/config.toml`:
  email confirmation is enabled, TOTP enrollment and verification are enabled,
  and localhost development redirects are allowed.
- The free-plan Storage limit is set to the supported 50 MiB. Larger lecture
  uploads require a paid Supabase plan or direct-to-object-storage architecture.
- The web app uses the new publishable API key, not a legacy anon key.
- Browser, server, and proxy Supabase SSR clients are implemented.
- Next.js `proxy.ts` validates claims and refreshes session cookies.
- `/supabase-example` reads the remote `todos` table through PostgREST and RLS.
- The live Auth health check, public database query, typecheck, lint, tests,
  and production build pass.

Repeatable commands:

```powershell
# Link the project and preview pending migrations.
corepack pnpm supabase:setup

# Push hosted config and migrations, verify buckets, and run the live smoke test.
corepack pnpm supabase:setup:apply

# Run only the non-mutating live integration check.
corepack pnpm supabase:verify
```

## Local tooling

Verified:

- Node.js 24.16.0 is installed.
- pnpm 10.34.4 works through Corepack. Bare `pnpm` is not assumed to be on
  `PATH`.
- GitHub CLI is installed and authenticated.
- Vercel CLI is installed and authenticated.
- The Vercel project `note-kb` is linked locally.
- GitHub repository `duncanmackinnon/note-kb` uses squash-only merges,
  automatic branch deletion, protected `main`, and required `typescript` and
  `worker` checks.

Additional local state:

- Python 3.12.13 is managed by `uv` in `services/worker/.venv`.
- `uv` 0.11.21 is installed; a shell opened before installation may need to be
  restarted before `uv` resolves directly from `PATH`.
- Docker Desktop is not installed.
- FFmpeg 8.1.1 is installed through WinGet. Media inspection, normalization,
  and local clip generation pass.

Docker remains optional for the application runtime but is required to run the
local Supabase stack and pgTAP RLS suite.

## Remaining external setup

The complete ordered checklist is maintained in
[External accounts and credentials setup](./setup.md).

The primary remaining actions are:

- Connect GitHub to the existing Vercel project.
- Confirm the existing Temporal Cloud key belongs to a Namespace Write Service
  Account.
- When the Worker deployment files are ready, create the Railway project.
- When backend persistence requires it, create the Supabase Worker secret key.
- Soniox is funded and passed a live upload, diarization, transcription, and
  transcript cleanup run.
- Add OpenAI API project credits or increase its usage limit. The repository
  key authenticates and can list the configured model, but generation returns
  HTTP 429 for exhausted quota. The stale Windows user-level key that caused
  HTTP 401 has been removed.
- Voyage is configured and its live `voyage-4` embedding probe returned a
  1024-dimensional vector.
- Modal, Sentry, and Hugging Face remain optional for the current local path.
  Hugging Face is needed only to download gated pyannote pretrained weights;
  it is not needed when Soniox supplies speaker diarization.
- Configure a verified email domain and Resend SMTP after the Auth UI exists
  and before external Auth testing.
- Create Sentry projects when SDK integration begins or before external
  testing, with strict PII controls.

## Current application mode

The local Next.js app now runs with `DEMO_MODE=false`. A development-only login
creates a real Supabase Auth session and bootstraps an isolated workspace and
course. The live dashboard creates lectures, uploads source media to private
Supabase Storage, enqueues processing, displays stage status/errors, and reads
persisted transcript previews through RLS.

The original evidence-rich lecture workspace remains the demo/sample renderer.
Connecting live generated notes, concepts, clips, and study artifacts to that
full renderer is still pending.

The Worker now has real Soniox, OpenAI Responses API, and Voyage adapters.
All 15 local processing stages are implemented and persist inspectable
artifacts. A complete offline smoke test passed media normalization,
transcription, diarization, professor inference, turn classification,
correction, embeddings, notes, study materials, clip generation, publication,
and cleanup scheduling. The remaining provider blocker is OpenAI API quota.

The June 21 live application smoke test confirmed that Soniox funding is now
active: a private Storage recording was downloaded by the queue Worker,
normalized, transcribed, diarized, and persisted to PostgreSQL. Processing then
stopped at `classify_turns` because the valid OpenAI project key returned HTTP
429 for exhausted API quota.

## Temporal Local

Completed and verified:

- Python 3.12.13 Worker virtual environment exists under
  `services/worker/.venv`.
- `uv` 0.11.21 and Temporal CLI 1.7.2 are installed.
- Temporal Python SDK 1.29.0 is installed from the locked dependency set.
- Temporal Local runs persistently on `127.0.0.1:7233` with its Web UI at
  `http://localhost:8233`.
- The Lattice Worker polls `lecture-processing`.
- A real `LectureProcessingWorkflow` smoke test completed all 15 Activity
  boundaries.
- The smoke test exposed and fixed an Activity-result conversion bug and a
  local-vs-Cloud TLS configuration conflict.

Commands:

```powershell
corepack pnpm temporal:local:start
corepack pnpm temporal:local:smoke
corepack pnpm temporal:local:stop
```

Temporal Cloud remains a separate pending deployment step.

## Intentionally omitted

- Local GPU drivers, CUDA, PyTorch, pyannote weights, and separation models.
  These are optional because the selected Soniox API path includes speaker
  diarization.
- Local document converters; production processing can use cloud images.
