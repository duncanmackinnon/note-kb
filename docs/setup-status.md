# Setup status

Last verified: June 19, 2026.

## Supabase development project

Completed and verified:

- Hosted project `lattice-dev` exists in `ca-central-1`.
- Supabase CLI 2.107.0 is pinned in the repository, authenticated, and linked
  to project `fszoesmasryrwqrpevgz`.
- All five repository migrations are applied remotely:
  initial schema, cleanup functions, RLS hardening, processing queue, and the
  read-only `todos` integration check.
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

Not currently available on `PATH`:

- Python 3.12; only Python 3.10 is installed.
- `uv`.
- Docker Desktop.

Python 3.12 and `uv` are required for local worker development. Docker remains
optional for the application runtime but is required to run the local Supabase
stack and pgTAP RLS suite.

## Remaining user or product decisions

- Add GitHub as a Vercel account login connection. The CLI cannot connect the
  repository until this account-level Dashboard step is completed.
- Choose the deployed development URL, then replace the localhost-only Supabase
  Auth site URL and add its callback URLs.
- Implement the visible authentication flow: sign-up, confirmation callback,
  login, logout, password recovery, and protected routes.
- Create the first test user after the authentication UI exists.
- Confirm no external system uses legacy Supabase JWT API keys, then deactivate
  legacy `anon` and `service_role` keys in **Settings → API Keys**. The app
  already uses the new publishable-key format.
- Configure worker-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`)
  in the eventual worker host. They must not be exposed through
  `NEXT_PUBLIC_*` variables.
- Create Temporal Cloud and Modal workspaces and credentials. Follow the
  [Temporal Cloud setup guide](./temporal-setup.md) for the Namespace, Service
  Account, Worker, smoke-test, and deployment procedure.
- Select the long-running worker container host.
- Select production model providers after representative evaluation fixtures
  exist.

## Current application mode

The Supabase integration is live, but the main lecture workspace still runs
with `DEMO_MODE=true`. The connected `todos` route is an infrastructure smoke
test; application repositories have not yet been switched from deterministic
demo data to authenticated Supabase data.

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

- Local GPU drivers, CUDA, PyTorch, diarization models, and separation models.
- Local FFmpeg and document converters; production processing uses cloud images.
