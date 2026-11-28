# Temporal Cloud setup for Lattice

Last verified against the repository and Temporal documentation: June 19, 2026.

This guide configures the optional Temporal orchestration path for Lattice. It
covers Temporal Cloud account setup, local development, worker installation,
workflow execution, container deployment, monitoring, security, and the gaps
that remain before Temporal can replace the current demo and Postgres-queue
paths.

## 1. What Temporal does in this repository

Temporal is the durable orchestrator for the lecture-processing pipeline. The
Temporal Service stores Workflow state and schedules work. A continuously
running Python Worker polls the `lecture-processing` Task Queue and executes the
repository's Workflow and Activity code.

```mermaid
flowchart LR
    Starter["API or CLI starter"] --> Cloud["Temporal Cloud namespace"]
    Cloud --> Queue["lecture-processing Task Queue"]
    Queue --> Worker["Python Temporal Worker"]
    Worker --> Workflow["LectureProcessingWorkflow"]
    Workflow --> Activity["execute_lecture_stage Activity"]
    Activity --> Pipeline["LecturePipeline"]
    Pipeline --> Providers["Speech / LLM / embedding providers"]
    Pipeline --> Storage["Supabase Storage and database artifacts"]
```

Important boundaries:

- Temporal Cloud does not run application code. The Worker runs application
  code and must remain online.
- A Task Queue is a routing name, not a queue that must be provisioned in the
  Cloud UI. It becomes active when a Worker polls it or a Workflow targets it.
- Workflow inputs and results become part of durable Event History. Do not put
  raw audio, transcript bodies, signed URLs with long expirations, API keys, or
  other sensitive payloads in Workflow arguments.
- The Worker may be deployed independently of the web application. Do not run
  this long-lived process in a Vercel function.

## 2. Current implementation

The Temporal adapter is implemented in
`services/worker/src/note_kb_worker/temporal_worker.py`.

It currently registers:

- Workflow type: `LectureProcessingWorkflow`
- Activity type: `execute_lecture_stage`
- Task Queue: `lecture-processing`
- Activity Start-to-Close timeout: 20 minutes
- Retry initial interval: 5 seconds
- Retry maximum interval: 2 minutes
- Retry maximum attempts: 4
- Non-retryable exception type: `ValueError`

The Workflow executes these stages sequentially:

1. `validate_sources`
2. `normalize_media`
3. `transcribe`
4. `diarize`
5. `infer_professor`
6. `align_multimodal_timeline`
7. `classify_turns`
8. `recover_interruptions`
9. `correct_transcript`
10. `update_course_model`
11. `generate_notes`
12. `generate_study_materials`
13. `generate_clips`
14. `publish`
15. `cleanup_raw_media`

Only source validation, media normalization, and transcription have concrete
pipeline handlers today. Later stages return explicit `skipped` results until
their adapters are implemented.

The Worker currently registers demo providers only. Setting a production
provider name without also updating `build_registry()` will fail provider
resolution.

### Current integration limitations

Temporal is not yet the active application submission path:

- `POST /api/v1/lectures/[lectureId]/process` returns deterministic demo data.
- The deployed database path uses the private Postgres `pgmq` worker.
- No production API route currently calls `Client.start_workflow()`.
- `LectureWorkflowInput` contains filesystem paths. A path from a web server is
  not automatically available inside a separate Worker container.
- The existing Worker Dockerfile installs the base dependencies and starts the
  Postgres queue worker. It does not install the `temporal` optional dependency
  or start `note-kb-temporal-worker`.

The setup below can run and verify Temporal directly. Switching production
traffic to it requires resolving the items in
[Section 15](#15-production-readiness-gaps).

## 3. Recommended environment layout

Use a separate Namespace per environment:

| Environment | Suggested Namespace ID | Purpose |
| --- | --- | --- |
| Development | `lattice-dev` | Manual and integration testing |
| Staging | `lattice-staging` | Deployment and migration verification |
| Production | `lattice-prod` | Real user workloads |

Temporal Cloud returns the complete Namespace name in this form:

```text
<namespace-id>.<account-id>
```

Do not set `TEMPORAL_NAMESPACE=lattice-dev` unless that is exactly what the
Cloud UI displays. Cloud SDK connections normally require the complete
Namespace-and-Account-ID value.

Use one Namespace-scoped Service Account per environment. A machine Worker
should not use a human user's API key. Grant `Write` Namespace permission for
normal Workflow and Worker operation; retain `Admin` only where management
operations require it.

## 4. Create the Temporal Cloud resources

1. Sign in to [Temporal Cloud](https://cloud.temporal.io/).
2. Create or select the account for Lattice.
3. Open **Namespaces** and create `lattice-dev`.
4. Select API-key authentication.
5. Choose a region close to the long-running Worker and data services.
   Supabase currently runs in `ca-central-1`, so prefer a nearby supported
   Temporal region when available.
6. Set Workflow Event History retention. Temporal Cloud defaults to 30 days.
   Shorter development retention reduces clutter; production retention should
   reflect debugging, audit, privacy, and cost requirements.
7. Open the Namespace's **Authentication** section.
8. Generate a Namespace-scoped Service Account/API key.
9. Record these values immediately:

   - Namespace: `<namespace-id>.<account-id>`
   - gRPC endpoint, including port `7233`
   - API key

Temporal displays the API key only when it is created. Store it in a password
manager or secret manager, not in Git.

Official references:

- [Get started with Temporal Cloud](https://docs.temporal.io/cloud/get-started)
- [Cloud Namespaces](https://docs.temporal.io/cloud/namespaces)
- [Service Accounts](https://docs.temporal.io/cloud/service-accounts)
- [API keys](https://docs.temporal.io/cloud/api-keys)

## 5. Configure environment variables

Set these values in `services/worker/.env` for local development:

```dotenv
APP_ENV=development
DEMO_MODE=true

TEMPORAL_ADDRESS=<namespace-endpoint>:7233
TEMPORAL_NAMESPACE=<namespace-id>.<account-id>
TEMPORAL_API_KEY=<namespace-scoped-api-key>
TEMPORAL_TLS=true

# Required as the real pipeline becomes database-backed.
DATABASE_URL=
SUPABASE_URL=https://fszoesmasryrwqrpevgz.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
```

Example shape only:

```dotenv
TEMPORAL_ADDRESS=lattice-dev.a1b2c.tmprl.cloud:7233
TEMPORAL_NAMESPACE=lattice-dev.a1b2c
TEMPORAL_API_KEY=...
```

Use the exact endpoint displayed by Temporal Cloud. Do not copy the example
account identifier.

The Settings class reads `.env` from the Worker directory or the repository
root. Environment variables supplied by the container host override `.env`.

### Secret placement

| Variable | Local development | Deployed Worker | Browser/Vercel client |
| --- | --- | --- | --- |
| `TEMPORAL_ADDRESS` | `.env` | Environment variable | No |
| `TEMPORAL_NAMESPACE` | `.env` | Environment variable | No |
| `TEMPORAL_API_KEY` | ignored `.env` | Secret manager | Never |
| `DATABASE_URL` | ignored `.env` | Secret manager | Never |
| `SUPABASE_SERVICE_ROLE_KEY` | ignored `.env` | Secret manager | Never |

Never prefix Worker credentials with `NEXT_PUBLIC_`.

## 6. Install the Worker toolchain on Windows

The Worker requires Python 3.12 and `uv`. The current machine audit found
Python 3.10 but not Python 3.12 or `uv`.

After installing Python 3.12 and `uv`, verify:

```powershell
py -3.12 --version
uv --version
```

Install the Worker with the Temporal and development dependency groups:

```powershell
Set-Location C:\Users\dunca\note-kb\services\worker
uv sync --frozen --extra temporal --extra dev
```

Verify the package configuration without printing secret values:

```powershell
uv run note-kb-worker doctor
```

Expected fields include:

```json
{
  "app_env": "development",
  "demo_mode": true,
  "database_configured": false,
  "temporal_configured": true
}
```

Run Worker tests:

```powershell
uv run pytest
uv run ruff check .
uv run mypy
```

`temporal_worker.py` is currently excluded from strict mypy checking. Treat
that as a known quality gap before production.

## 7. Run against Temporal Cloud

From `services/worker`:

```powershell
uv run note-kb-temporal-worker
```

Equivalent command:

```powershell
uv run note-kb-worker temporal-worker
```

A healthy Worker remains running and polls `lecture-processing`. A process that
immediately exits is not healthy.

In Temporal Cloud:

1. Open the `lattice-dev` Namespace.
2. Open **Workers** or **Task Queues**.
3. Find `lecture-processing`.
4. Confirm at least one Workflow and Activity poller appears.

The Worker process must be started before a Workflow can make progress.
Starting a Workflow without a Worker is valid, but its first Workflow Task will
remain pending.

## 8. Optional local Temporal development server

Temporal CLI provides a local development service and Web UI. This is useful
for fast Workflow tests without a Cloud Namespace.

The repository automates the verified local sequence:

```powershell
corepack pnpm temporal:local:start
corepack pnpm temporal:local:smoke
corepack pnpm temporal:local:stop
```

The start command uses a persistent SQLite file under `tmp/temporal-local`,
starts the Python Worker with Cloud TLS explicitly disabled, and leaves the
Temporal Web UI at `http://localhost:8233`.

Start it:

```powershell
temporal server start-dev
```

Configure the Worker shell:

```powershell
$env:TEMPORAL_ADDRESS = "127.0.0.1:7233"
$env:TEMPORAL_NAMESPACE = "default"
$env:TEMPORAL_API_KEY = ""
$env:TEMPORAL_TLS = "false"
```

Then run:

```powershell
Set-Location C:\Users\dunca\note-kb\services\worker
uv run note-kb-temporal-worker
```

Local mode uses an unsecured loopback connection. Cloud mode must use API-key
or mTLS authentication.

See [Temporal CLI setup](https://docs.temporal.io/cli/setup-cli).

## 9. Start a smoke-test Workflow

For the current implementation, the source path and work directory must be
accessible to the Worker process. The simplest smoke test runs the starter and
Worker on the same machine.

Create a JSON input file:

```powershell
New-Item -ItemType Directory -Path tmp -Force | Out-Null

@'
{
  "lecture_id": "temporal-smoke-001",
  "source_path": "C:\\absolute\\path\\to\\sample.mp3",
  "work_dir": "C:\\Users\\dunca\\note-kb\\tmp\\temporal-smoke-001",
  "language": "en",
  "vocabulary": []
}
'@ | Set-Content -LiteralPath tmp\temporal-smoke-input.json -Encoding utf8
```

With the Temporal CLI configured through `TEMPORAL_ADDRESS`,
`TEMPORAL_NAMESPACE`, and `TEMPORAL_API_KEY`, start the Workflow:

```powershell
temporal workflow start `
  --workflow-id "lecture:temporal-smoke-001:v1" `
  --type "LectureProcessingWorkflow" `
  --task-queue "lecture-processing" `
  --input-file tmp\temporal-smoke-input.json
```

Inspect it:

```powershell
temporal workflow describe --workflow-id "lecture:temporal-smoke-001:v1"
temporal workflow show --workflow-id "lecture:temporal-smoke-001:v1"
```

Or use the Namespace's **Workflows** page in Temporal Cloud.

Because `DEMO_MODE=true`, missing local media tools may produce a controlled
demo result rather than a production failure. This smoke test validates
connectivity, registration, Task Queue routing, payload conversion, retries,
and Workflow history, not production media quality.

## 10. Python starter example

Application code should eventually start Workflows through the Python SDK or a
dedicated internal orchestration service. The core pattern is:

```python
import asyncio
import os

from temporalio.client import Client

from note_kb_worker.temporal_worker import (
    LectureProcessingWorkflow,
    LectureWorkflowInput,
)


async def main() -> None:
    api_key = os.environ.get("TEMPORAL_API_KEY")
    client = await Client.connect(
        os.environ["TEMPORAL_ADDRESS"],
        namespace=os.environ["TEMPORAL_NAMESPACE"],
        api_key=api_key,
        tls=True if api_key else False,
    )

    handle = await client.start_workflow(
        LectureProcessingWorkflow.run,
        LectureWorkflowInput(
            lecture_id="temporal-smoke-001",
            source_path=r"C:\absolute\path\to\sample.mp3",
            work_dir=r"C:\Users\dunca\note-kb\tmp\temporal-smoke-001",
            language="en",
            vocabulary=(),
        ),
        id="lecture:temporal-smoke-001:v1",
        task_queue="lecture-processing",
    )
    print(handle.id, handle.run_id)


asyncio.run(main())
```

Use `start_workflow()` for request/response APIs so the caller receives the
Workflow and Run IDs immediately. Do not block a Vercel request until the
lecture finishes.

## 11. Container deployment

Use an always-on container service capable of:

- Running a long-lived process
- Restarting failed processes
- Injecting secrets
- Sending termination signals and allowing graceful shutdown
- Providing outbound TLS/gRPC access to Temporal Cloud
- Mounting or downloading any files needed by Activities
- Preserving logs and exposing health information

### The current Dockerfile is not a Temporal image

`services/worker/Dockerfile` currently:

- Runs `uv sync --frozen --no-dev`
- Starts `note-kb-worker queue-worker`

For a dedicated Temporal image, install the optional dependency and change the
process:

```dockerfile
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy

WORKDIR /app

RUN pip install --no-cache-dir uv

COPY pyproject.toml uv.lock ./
COPY src ./src

RUN uv sync --frozen --no-dev --extra temporal

USER 65532:65532

CMD ["uv", "run", "--no-sync", "note-kb-temporal-worker"]
```

Alternatively, keep one image and override the startup command, but the image
must still install the `temporal` extra.

### Required deployed secrets

At minimum:

```text
APP_ENV=staging
DEMO_MODE=true
TEMPORAL_ADDRESS=...
TEMPORAL_NAMESPACE=...
TEMPORAL_API_KEY=...
```

As real stages are enabled:

```text
DATABASE_URL=...
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
SPEECH_PRIMARY_PROVIDER=...
LLM_SYNTHESIS_PROVIDER=...
EMBEDDING_PROVIDER=...
RERANK_PROVIDER=...
```

Provider-specific keys must be added only when their adapter is enabled.

## 12. Deployment and upgrade policy

Temporal Workflow code must remain deterministic across replay. Treat changes
to the following as compatibility-sensitive:

- Workflow stage order
- Branching behavior
- Activity names
- Workflow input and result types
- Retry and timeout behavior
- Serialization formats

Before production:

1. Add Workflow replay tests using captured Event Histories.
2. Adopt Temporal Worker Versioning for incompatible Workflow changes.
3. Roll out new Worker versions gradually.
4. Keep old compatible Workers available until old executions complete or are
   safely migrated.
5. Configure graceful shutdown so deployments stop polling before termination.

Temporal recommends Worker Versioning as the normal production rollout model.
See [Worker deployment best practices](https://docs.temporal.io/best-practices/worker).

## 13. Monitoring and operations

Monitor these signals:

| Signal | Meaning |
| --- | --- |
| No Task Queue pollers | Worker is stopped, misconfigured, or cannot connect |
| Workflow Task backlog | Workflow Workers are unavailable or overloaded |
| Activity backlog | Activity capacity is insufficient |
| Schedule-to-Start latency | Work is waiting too long for a Worker |
| Activity retry count | Provider, network, or deterministic processing failure |
| Workflow failure | Non-recoverable orchestration or Activity failure |
| Worker restarts | Host instability, memory pressure, or unhandled process errors |

Useful CLI commands:

```powershell
temporal workflow list
temporal worker list --query 'TaskQueue="lecture-processing"'
temporal workflow describe --workflow-id "<workflow-id>"
temporal workflow show --workflow-id "<workflow-id>"
```

Use the Temporal Web UI to inspect:

- Pending and completed Activities
- Retry attempts and failure stack traces
- Workflow Event History
- Task Queue pollers
- Workflow input and result payloads

This is why sensitive lecture content should not be placed directly in
Workflow payloads.

## 14. Failure and retry behavior

Current Activity behavior:

- Each stage has up to four attempts.
- Retry delay begins at five seconds.
- Retry delay is capped at two minutes.
- `ValueError` is treated as non-retryable.
- A returned stage result with `status="failed"` stops later stages.
- An Activity exception is handled by Temporal's retry policy.

Before real media workloads:

- Add Activity heartbeat calls for long-running transcription, conversion,
  separation, and OCR operations.
- Configure Heartbeat Timeouts so dead containers are detected before the
  20-minute Start-to-Close timeout.
- Distinguish permanent input failures from transient provider failures with
  explicit Application Error types.
- Add Schedule-to-Close timeouts where total retry duration must be bounded.
- Make every Activity idempotent because it may execute more than once.
- Write artifact records with stable idempotency keys before reporting success.
- Ensure cleanup is safe when earlier stages failed or were retried.

## 15. Production-readiness gaps

Do not route real uploads into Temporal until these are addressed:

### A. Replace filesystem paths

Current Workflow input contains `source_path` and `work_dir`. In a distributed
deployment, replace those with:

- Supabase object identifiers
- Immutable artifact/version IDs
- Short-lived signed download and upload URLs generated inside Activities
- A temporary directory created by the Worker

The Worker should download source material at Activity execution time rather
than relying on a path created by the web application.

### B. Add a real Workflow starter

Implement an internal server-side function or API route that:

1. Authorizes workspace access.
2. Creates a processing-run database record.
3. Builds an idempotent Workflow ID such as `lecture:<lecture-id>:<revision>`.
4. Calls `Client.start_workflow()`.
5. Stores the Temporal Run ID.
6. Returns HTTP 202 without waiting for completion.

Do not expose `TEMPORAL_API_KEY` to the browser.

### C. Persist stage state

`execute_lecture_stage` currently returns a result but does not write
`processing_stage_attempts` or artifact versions to Supabase. Persist:

- Attempt number
- Worker build/version
- Stage status
- Provider and model
- Input artifact versions
- Output artifact versions
- Metrics, cost, and error classification

### D. Register production providers

`build_registry()` currently registers only demo providers. Add credential-gated
adapters and fail clearly if a configured provider is unavailable.

### E. Improve Worker lifecycle

Add:

- Structured startup and shutdown logs
- Graceful shutdown timeout
- Health/readiness endpoint or host-native process check
- SDK metrics export
- Worker identity/build ID
- Worker Versioning configuration

### F. Protect payloads

Temporal Cloud encrypts traffic, but Workflow payloads remain visible to
authorized operators in Event History unless a payload codec is used. If
payloads ever contain sensitive text, implement client-side payload encryption
with a Temporal Data Converter/Codec Server. Prefer identifiers over sensitive
payloads even when encryption is available.

See [Temporal data encryption](https://docs.temporal.io/production-deployment/data-encryption).

## 16. Security checklist

- Use a Namespace-scoped Service Account for each environment.
- Use `Write` rather than `Admin` permission for normal Worker operation where
  possible.
- Store API keys only in a secret manager.
- Rotate keys by adding a replacement, updating Workers, verifying connections,
  and then revoking the old key.
- Never log `TEMPORAL_API_KEY`.
- Never pass provider secrets as Workflow arguments.
- Separate development, staging, and production Namespaces.
- Restrict human access using least-privilege Namespace permissions.
- Review Event History payloads before using real lecture data.
- Do not store raw audio or full transcript bodies in Workflow history.

See:

- [Cloud access control](https://docs.temporal.io/best-practices/cloud-access-control)
- [Security controls](https://docs.temporal.io/best-practices/security-controls)
- [Temporal Cloud security](https://docs.temporal.io/cloud/security)

## 17. Troubleshooting

### `TEMPORAL_ADDRESS is required`

The Worker did not load an address. Confirm `services/worker/.env` exists or
the host provides the variable.

### Authentication or TLS failure

Confirm:

- The API key is active.
- The Service Account can access this Namespace.
- `TEMPORAL_NAMESPACE` contains the full Namespace-and-Account-ID.
- `TEMPORAL_ADDRESS` matches the Namespace endpoint and includes port `7233`.
- The machine clock is synchronized.
- The host permits outbound gRPC/TLS traffic.

### Workflow remains pending

Usually no compatible Worker is polling `lecture-processing`. Confirm the
Worker is running in the same Namespace and inspect Task Queue pollers.

### Workflow type not found

The Worker may be polling but not registering `LectureProcessingWorkflow`.
Verify it was started with `note-kb-temporal-worker`, not `queue-worker`.

### `No module named temporalio`

Install the optional dependency:

```powershell
uv sync --frozen --extra temporal
```

### Source file not found

The path in `LectureWorkflowInput.source_path` exists on the starter machine but
not the Worker machine. For a local smoke test, run both on one machine. For
deployment, replace filesystem paths with storage identifiers.

### Activity repeatedly times out

The current Start-to-Close timeout is 20 minutes and no heartbeat timeout is
configured. Check provider latency, Worker logs, CPU/memory, network access,
and whether the operation should heartbeat or run in specialized cloud compute.

### Workflow completes with many skipped stages

This is expected today. Only the first media stages are implemented; later
adapters intentionally report `skipped`.

## 18. Definition of done

Development Temporal setup is complete when:

- [ ] `lattice-dev` Namespace exists.
- [ ] A Namespace-scoped Service Account and API key exist.
- [ ] `TEMPORAL_ADDRESS`, `TEMPORAL_NAMESPACE`, and `TEMPORAL_API_KEY` are set.
- [ ] Python 3.12 and `uv` are installed.
- [ ] `uv sync --frozen --extra temporal --extra dev` succeeds.
- [ ] `uv run note-kb-worker doctor` reports `temporal_configured: true`.
- [ ] `uv run note-kb-temporal-worker` remains running.
- [ ] Temporal Cloud shows a poller on `lecture-processing`.
- [ ] A smoke-test Workflow starts and completes.
- [ ] Workflow Event History contains no secrets or raw lecture payloads.

Production activation additionally requires:

- [ ] Storage identifiers replace cross-host filesystem paths.
- [ ] A server-side Workflow starter replaces the demo process response.
- [ ] Stage attempts and artifacts persist to Supabase.
- [ ] Production providers are registered.
- [ ] Activity heartbeats and permanent/transient errors are implemented.
- [ ] Worker Versioning and replay tests are in place.
- [ ] Graceful shutdown and metrics are configured.
- [ ] A staging deployment passes end-to-end processing tests.

## 19. Primary Temporal references

- [Temporal Cloud quick start](https://docs.temporal.io/cloud/get-started)
- [Python Client](https://docs.temporal.io/develop/python/client/temporal-client)
- [Workers](https://docs.temporal.io/workers)
- [Task Queues](https://docs.temporal.io/task-queue)
- [Temporal CLI](https://docs.temporal.io/cli)
- [Worker performance](https://docs.temporal.io/develop/worker-performance)
- [Worker shutdown](https://docs.temporal.io/encyclopedia/workers/worker-shutdown)
- [Worker deployment best practices](https://docs.temporal.io/best-practices/worker)
