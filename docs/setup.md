# Infrastructure and account setup

The project runs in demo mode without external accounts. Configure real services
in this order so data and workflow boundaries exist before providers receive
course material.

## 1. Local prerequisites

Install:

- Node.js 24 LTS and Corepack.
- Corepack; the repository pins pnpm 10.
- Python 3.12 and `uv`.
- GitHub CLI.

Optional:

- Docker Desktop, only for running the local Supabase stack and RLS tests.
- FFmpeg/Poppler/LibreOffice, only for preparing private evaluation fixtures
  locally. Production copies live in cloud container images.

No local GPU, CUDA installation, or local ML model download is required. The
web and mobile applications are thin clients. Normal inference uses hosted
providers and exceptional media processing uses cloud compute.

Validate the completed local setup:

```powershell
corepack pnpm infra:doctor
```

## 2. Supabase

Create a development project first. Add separate staging and production
projects before external testing and release.

1. Copy the project URL, anon key, service-role key, direct database URL, and
   pooled database URL.
2. Link the CLI project and apply `supabase/migrations`.
3. Confirm `vector`, `pgcrypto`, `pg_trgm`, and `pgmq` are enabled.
4. Verify private buckets:
   `raw-audio-temp`, `derived-audio-temp`, `course-materials`, `exports`.
5. Run RLS tests with two users in different workspaces before loading real data.
6. Configure scheduled calls to the cleanup functions.

The repository automates project linking, migration checks, deployment, and
the live SSR smoke test:

```powershell
# Link the project derived from apps/web/.env.local and preview migrations.
corepack pnpm supabase:setup

# Synchronize hosted config, apply migrations, verify buckets, and smoke-test
# Auth, PostgREST, RLS, and the todos example.
corepack pnpm supabase:setup:apply

# Repeat only the non-mutating live verification.
corepack pnpm supabase:verify
```

The service-role key is worker-only. Never expose it through a `NEXT_PUBLIC_*`
variable.

### Why RLS stays enabled

RLS is required. The browser and mobile clients authenticate with Supabase and
can call the database/storage APIs with a user JWT. RLS ensures a bug in an API
route or client query cannot cross workspace boundaries.

The hardened policies enforce:

- Members can access only their workspaces.
- Users create their first workspace through `create_workspace(...)`.
- Generated transcripts, reconstructions, notes, graphs, and processing records
  are writable only by service-role cloud workers.
- Mastery and study histories are private to the student.
- Foreign references cannot point into another workspace.
- Storage paths must begin with a valid workspace UUID.

The service-role key bypasses RLS by design and therefore exists only in cloud
workers/server-side code.

## 3. Temporal Cloud

The complete repository-specific guide is
[Temporal Cloud setup](./temporal-setup.md).

At a minimum:

1. Create a Namespace per environment.
2. Create a Namespace-scoped Service Account and API key.
3. Set `TEMPORAL_ADDRESS`, `TEMPORAL_NAMESPACE`, and `TEMPORAL_API_KEY`.
4. Install the Worker with `uv sync --frozen --extra temporal`.
5. Run `uv run note-kb-temporal-worker`.
6. Confirm the `lecture-processing` Task Queue has active pollers.

Do not deploy the current Worker Dockerfile unchanged for Temporal. Its default
image installs the base dependencies and starts the Postgres queue worker. The
Temporal guide includes the required image and command changes.

Workflow histories contain identifiers and stage outputs; do not place raw audio
or full transcripts in workflow inputs.

## 4. Cloud compute

The application does not use the developer's or student's GPU.

Use:

- Hosted APIs for normal ASR, embeddings, reranking, and language/multimodal
  reasoning.
- A small cloud container for Temporal polling and orchestration.
- Modal burst functions for FFmpeg, OCR, document conversion, and only the
  difficult overlap windows that justify specialized cloud compute.

The initial Modal scaffold is
`note_kb_worker.cloud_app`. It normalizes media from short-lived signed storage
URLs, so audio is not routed through the web server or stored on a developer
machine.

After creating the Modal account:

```powershell
Set-Location services/worker
uv run modal setup
uv run modal secret create lattice-worker-secrets `
  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...
uv run modal deploy -m note_kb_worker.cloud_app
uv run modal run -m note_kb_worker.cloud_app::cloud_runtime_probe
```

Do not install the `cloud-audio` optional dependency locally. It is reserved for
future cloud image builds after the separation/diarization benchmark selects
specific libraries and versions.

## 5. Provider accounts

Create development credentials only after the evaluation fixture pipeline works.

| Capability | Initial candidates | Required evaluation |
|---|---|---|
| ASR | Soniox, ElevenLabs, Voxtral/self-hosted | WER, terminology WER, timestamps, overlap behavior, cost |
| Diarization | Hosted diarization, cloud Pyannote | DER, professor loss, overlap recall |
| Separation | Narrow-window cloud models | professor preservation, artifact rate, ASR gain |
| Synthesis | Gemini, Anthropic, other benchmark leaders | grounded note coverage, citation precision, cost |
| Embeddings/rerank | local or hosted | recall@10, MRR, latency, cost |

No provider is selected solely from a public aggregate benchmark. Use the public
score to form a shortlist, then route using the course fixture results stored in
`evals/`.

Pyannote requires accepting model terms on Hugging Face and setting
`HUGGINGFACE_TOKEN`.

## 6. Web delivery and observability

For Vercel:

1. Connect the repository.
2. Set the root to the repository root.
3. Use `corepack pnpm build`; the web output is `apps/web/.next`.
4. Configure preview, staging, and production environment variables separately.
5. Do not put long-running processing in Vercel functions.

For Sentry or equivalent:

- Create separate frontend, API, and worker projects.
- Scrub transcript text, filenames, query content, and authorization headers.
- Tag errors with workspace-safe hashes, lecture ID, stage, provider, and model.

## 7. Environment variables

Copy `.env.example`. At minimum for a connected development environment:

```text
DEMO_MODE=false
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
TEMPORAL_ADDRESS=
TEMPORAL_NAMESPACE=
TEMPORAL_API_KEY=
```

Provider keys are optional until their adapter is enabled. Startup should fail
with a capability-specific message if an enabled provider lacks credentials.

Local `.env` files should remain in demo mode. Production secrets belong in
Vercel, the Temporal worker host, Modal Secrets, and the provider dashboards.

## 8. Production readiness checks

- Legal recording and course-material consent flow exists.
- Workspace deletion removes database rows, objects, voice profiles, and bundles.
- Raw-audio cleanup jobs are monitored and audited.
- RLS cross-workspace tests pass.
- Backup restore has been exercised.
- Provider data-retention settings are documented.
- Model and prompt versions are reproducible.
- Cost limits and per-workspace quotas are enforced.
- Reconstruction labels survive every export format.
