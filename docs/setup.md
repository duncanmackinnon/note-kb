# External accounts and credentials setup

Last audited: June 19, 2026.

This is the authoritative setup guide for work that requires you to create an
account, accept terms, add billing, grant third-party access, control DNS, or
view a secret that Codex cannot retrieve for you.

Do not send secret values in chat. Put them directly into the named local or
hosted secret store, then report only that the variable is present.

## 0. What I need from you

The repository can automate code, local configuration, validation, migrations,
and most CLI-based deployment work. You are needed only for actions that require
account ownership, billing consent, legal terms, DNS control, or viewing a
newly-created secret.

Use this phase order. Do not create later-phase credentials early.

| Phase | Service | Your action | Minimum permission or scope | Safe completion signal |
| --- | --- | --- | --- | --- |
| Now | Vercel + GitHub | Connect the existing Vercel project to `duncanmackinnon/note-kb` | Vercel GitHub App, **selected repository only**; no PAT | Repository connected and deployment URL |
| Now | Temporal Cloud | Confirm or replace the Worker machine identity | Namespace-scoped Service Account; account role `Read-Only`; Namespace permission `Write` | Service Account name, permission, expiry, key stored |
| Worker deployment | Railway | Create the always-on development Worker service | GitHub App, **selected repository only**; project/service member access only | Project, environment, service, spending limit |
| Worker persistence | Supabase | Create a dedicated backend secret key and confirm Postgres URI | One `sb_secret_...` key per backend component; full data access is unavoidable; Postgres session pooler if IPv4-only | Key stored, URI mode reported |
| Media deployment | Modal | Create a development Workspace and deployment identity | Service User with Contributor access only to the development Environment | Workspace, identity, local token stored |
| Real transcription | Soniox | Create the ASR project and key | Project-scoped server key | Project and key stored |
| Real generation | OpenAI | Create a project API key | Project-scoped server key; Worker-only | Key stored and live probe passes |
| Real retrieval | Voyage AI | Create one retrieval key | Dedicated development API key; Worker-only | Key stored |
| Optional local diarization | Hugging Face | Accept pyannote terms only if replacing Soniox diarization | Fine-grained read access only to the required gated model | Optional; not required for the Soniox path |
| External auth testing | Domain + Resend | Verify a sending subdomain and configure SMTP | Resend **Sending access**, restricted to that domain | Domain verified and Supabase SMTP test passed |
| External testing | Sentry | Create web and Worker monitoring projects | Project member access; DSNs only, no organization API token | Project slugs and DSNs stored |

What not to send:

- API keys, passwords, database URLs, SMTP credentials, token IDs/secrets, or
  screenshots containing them
- GitHub, Vercel, Supabase, Google, or provider session cookies
- Real lecture files before retention, consent, and provider data-use terms are
  approved

What to send back is the non-secret checklist in
[Section 16](#16-safe-completion-report).

## 1. Current state: do not repeat this work

The following setup is already complete:

- GitHub repository `duncanmackinnon/note-kb` exists and is protected.
- Supabase project `lattice-dev` exists and is linked.
- Supabase migrations, RLS, extensions, Auth configuration, and private Storage
  buckets are deployed.
- The Supabase browser publishable key is configured.
- Vercel account and project `note-kb` exist and the CLI is authenticated.
- Temporal Local and the Python Worker are installed and verified.
- Temporal Cloud credentials are present and the Cloud connection succeeds for
  Namespace `quickstart-lattice-dev.hpfmo`.
- Node.js, pnpm through Corepack, Python 3.12 through `uv`, and the Temporal CLI
  are installed.

These commands are for verification, not account creation:

```powershell
corepack pnpm supabase:verify
corepack pnpm temporal:local:start
corepack pnpm temporal:local:smoke
```

## 2. Baseline service choices

This guide deliberately chooses one provider per capability. Creating every
candidate account would add cost, secret sprawl, and integration work without
improving the first production slice.

| Capability | Selected baseline | Why |
| --- | --- | --- |
| Web hosting | Vercel | Existing Next.js project |
| Database, Auth, Storage | Supabase | Existing deployed schema and RLS |
| Durable workflows | Temporal Cloud | Existing Python Workflow and Cloud connection |
| Long-running Worker host | Railway | Always-on container from the GitHub repository |
| Burst media compute | Modal | Existing cloud media function scaffold |
| Speech-to-text | Soniox | One project-scoped server API key |
| Structured generation | Gemini API | One model provider for initial synthesis and adjudication |
| Embeddings and reranking | Voyage AI | One account covers both retrieval capabilities |
| Open-source diarization models | Hugging Face | Fine-grained read access to gated pyannote models |
| Auth email delivery | Resend | Direct Supabase SMTP integration |
| Error monitoring | Sentry | Next.js and Python support |

Do not create accounts for the alternatives in
[Section 15](#15-services-not-needed-yet).

### Activation gates

Credentials do not implement an integration. The current provider registry
contains only deterministic `demo` speech, language, embedding, and reranking
providers. Create a provider credential only when its adapter is ready to be
implemented and tested.

| Capability | Current code state | Credential gate |
| --- | --- | --- |
| Supabase browser/Auth | Implemented and live | Publishable key already configured |
| Postgres queue Worker | Implemented | `DATABASE_URL` only |
| Temporal Worker | Implemented | Temporal Service Account key |
| Supabase administrative Worker access | Not yet consumed by Worker code | Create secret key with Worker persistence work |
| Railway deployment | Dedicated deployment files not yet added | Create project when deployment work starts |
| Modal FFmpeg probe/normalization | Scaffold implemented; signed URLs carry file access | Modal identity only; no Supabase secret required |
| Soniox, OpenAI, Voyage | Worker adapters and tests are implemented; Soniox and Voyage pass live probes | Add OpenAI API quota; its valid project key currently returns HTTP 429 |
| pyannote on Modal | Optional dependency group exists; Soniox currently supplies diarization | Create a gated-model token only if this fallback is activated |
| Resend SMTP | Auth UI not implemented | Configure before external Auth testing |
| Sentry | SDKs not installed | Configure before external testing |

## 3. Secret-handling rules

Use these rules for every service:

1. Create development credentials, not production credentials.
2. Use one key per application and environment.
3. Select the narrowest available permission.
4. Store the secret immediately; many providers show it only once.
5. Never put server keys in a variable beginning with `NEXT_PUBLIC_`.
6. Never commit `.env`, `.env.local`, tokens, database URLs, or screenshots of
   credential pages.
7. Do not paste credentials into an issue, pull request, chat, or documentation.
8. Add billing alerts and a low development spend limit where the provider
   supports them.
9. Use synthetic fixtures until provider retention and training policies have
   been reviewed for real lecture data.

The repository ignores local environment files. Worker development secrets go
in `C:\Users\dunca\note-kb\.env` or
`C:\Users\dunca\note-kb\services\worker\.env`.

### Secret placement matrix

| Destination | Allowed configuration | Explicitly prohibited |
| --- | --- | --- |
| `apps/web/.env.local` | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `DEMO_MODE` | Service-role/secret keys, database URLs, provider keys |
| Local Worker `.env` | `DATABASE_URL`, Temporal settings, active provider keys, retention settings | Browser publishable values are unnecessary except `SUPABASE_URL` when an adapter needs it |
| Vercel | Public web variables; later `NEXT_PUBLIC_SENTRY_DSN` | `DATABASE_URL`, Temporal key, Modal token, ASR/LLM/retrieval keys; Supabase secret unless a reviewed server-only route requires it |
| Railway Worker | `DATABASE_URL`, Temporal settings, active provider keys, `SENTRY_DSN`; later Supabase backend key when persistence uses it | Any `NEXT_PUBLIC_*` secret or personal deployment token |
| Modal local/CI deployment identity | `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` | Application data-plane secrets |
| Modal Function Secret | Later `HUGGINGFACE_TOKEN` for the gated pyannote image | Supabase backend key and Temporal API key for the signed-URL media function |
| Supabase SMTP settings | Restricted Resend sending key | General Resend full-access key |
| GitHub Actions | No runtime provider secrets are currently required | Production application credentials |

## 4. Vercel: finish the GitHub connection

### Existing

- Vercel user: `duncanmackinnon`
- Vercel project: `note-kb`
- Local project link: complete
- GitHub repository connection: incomplete

### Your actions

1. Sign in to [Vercel](https://vercel.com/).
2. Open your account settings and add GitHub under **Login Connections**.
3. Install or update the Vercel GitHub App.
4. Grant it access to **Selected repositories only**.
5. Select only `duncanmackinnon/note-kb`.
6. Open Vercel project **note-kb → Settings → Git**.
7. Connect `duncanmackinnon/note-kb`.
8. Confirm the production branch is `main`.

Do not create a GitHub personal access token. The Vercel GitHub App is the
correct integration and should have access only to this repository.

Official reference:
[Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github).

### Record safely

- Git connection status
- First generated `*.vercel.app` deployment URL

Do not add environment variables yet. Once the connection exists, Codex can
configure the project and validate a preview deployment.

## 5. Supabase: create Worker-only credentials

**Activation gate:** the current queue Worker uses `DATABASE_URL`; it does not
yet read `SUPABASE_SERVICE_ROLE_KEY`. Create the secret key when Worker artifact
persistence, signed-upload issuance, or another backend-only Supabase adapter is
being implemented. Do not create or distribute an elevated key merely because
the placeholder exists in `.env.example`.

### Existing

- Project: `lattice-dev`
- Project reference: `fszoesmasryrwqrpevgz`
- Browser publishable key: configured
- Schema and RLS: deployed
- `DATABASE_URL`: present locally
- Worker secret key: not present locally

### 5.1 Create a new secret API key

1. Open
   [Supabase project API Keys](https://supabase.com/dashboard/project/fszoesmasryrwqrpevgz/settings/api-keys).
2. Under **Secret keys**, create a key named `lattice-worker-dev`.
3. Copy it immediately.
4. Store it locally as:

   ```dotenv
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
   ```

The variable retains its historical name, but it should contain the newer
`sb_secret_...` key rather than the legacy JWT `service_role` key.

Secret keys bypass Row Level Security and have full backend access. They belong
only in:

- The local Worker `.env`
- Railway Worker variables
- Vercel server environment only if a server route requires an administrative
  Supabase operation

They must never be used by the browser or a Supabase SSR client that shares
user cookies. The current Modal media function uses short-lived signed URLs and
must not receive this key.

Official references:

- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Migrating to secret keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)

### 5.2 Confirm the database connection string

The long-running Worker uses `asyncpg`. Use either:

- The direct Postgres connection if the Worker host supports IPv6, or
- The Supabase **Session pooler**, port `5432`, for an IPv4-only host

Do not use the transaction pooler on port `6543` for this Worker because
transaction mode does not support prepared statements.

1. In Supabase, click **Connect**.
2. Select **Session pooler** if unsure about Railway IPv6 support.
3. Copy the URI and insert the database password.
4. Store the complete URI as `DATABASE_URL`.
5. If the password is unknown, reset it in database settings and update every
   stored connection string.

Official reference:
[Connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres).

### 5.3 Plan decision

The current Free project has a 50 MiB global Storage upload limit and may pause
after inactivity. This is enough for synthetic development, but not reliable
for normal full-length lecture uploads.

Do not upgrade solely to begin feature development. Upgrade Supabase to Pro
before:

- Testing real lecture files larger than 50 MiB
- Inviting external testers
- Depending on uninterrupted availability

### Record safely

- `SUPABASE_SERVICE_ROLE_KEY` stored: yes/no
- `DATABASE_URL` uses direct or session pooler
- Current plan: Free or Pro

Do not report either secret value.

## 6. Temporal Cloud: verify machine identity and permission

### Existing

- Cloud endpoint: configured
- Namespace: `quickstart-lattice-dev.hpfmo`
- API connection: verified

The remaining question is whether the existing API key belongs to a dedicated
Service Account or a human user.

### Your actions

1. Open [Temporal Cloud](https://cloud.temporal.io/).
2. Open the account containing `quickstart-lattice-dev`.
3. Go to **Settings → Service Accounts**.
4. Find or create `lattice-worker-dev`.
5. Assign the account-level role **Read-Only**.
6. Make it Namespace-scoped to `quickstart-lattice-dev`.
7. Grant Namespace permission **Write**.
8. Do not grant Namespace Admin for normal Worker execution.
9. Generate a new API key for this Service Account.
10. Replace the local `TEMPORAL_API_KEY` if the current key belongs to a human.
11. Add a rotation reminder before the key's expiry.

The API key inherits the Service Account's permissions. A Namespace Write
identity can run Workers and Workflow operations without managing the
Namespace.

Official references:

- [Temporal Service Accounts](https://docs.temporal.io/cloud/service-accounts)
- [Roles and Namespace permissions](https://docs.temporal.io/cloud/manage-access/roles-and-permissions)
- [API keys](https://docs.temporal.io/cloud/api-keys)

### Required variables

```dotenv
TEMPORAL_ADDRESS=<cloud-endpoint>:7233
TEMPORAL_NAMESPACE=quickstart-lattice-dev.hpfmo
TEMPORAL_API_KEY=<service-account-key>
TEMPORAL_TLS=true
```

These variables belong in the local Worker and Railway, not Vercel browser
variables or Modal Functions.

### Record safely

- Service Account name
- Namespace permission: Write
- API key expiry date
- Key stored locally: yes/no

## 7. Railway: create the always-on Worker project

Railway is the selected host for the long-running Temporal Worker. Temporal
Cloud does not execute Worker code.

**Activation gate:** create the project when the dedicated Temporal Worker
Dockerfile and health/deployment behavior are ready. An empty project is safe
to create earlier, but it does not unblock current local development.

### Your actions

1. Create a [Railway](https://railway.com/) account using GitHub.
2. Authorize Railway for **Selected repositories only**.
3. Select only `duncanmackinnon/note-kb`.
4. Create a project named `lattice-worker-dev`.
5. Create an environment named `development`.
6. Create an empty service named `temporal-worker`.
7. Do not attach the repository or deploy yet. The repository still needs the
   dedicated Temporal Dockerfile and deployment health behavior.
8. Add a payment method if Railway requires it for continuous execution.
9. Add a low development usage alert.
10. Optionally set a hard monthly limit, understanding that Railway will shut
    down workloads when it is reached.
11. Keep **App Sleep / Serverless** disabled for this service. A Temporal Worker
    must continuously poll its Task Queue.
12. Do not generate a public domain. The Worker only needs outbound access.

Official references:

- [Railway services](https://docs.railway.com/services)
- [Dockerfiles](https://docs.railway.com/builds/dockerfiles)
- [Variables](https://docs.railway.com/variables)
- [Cost controls](https://docs.railway.com/pricing/cost-control)

### Variables Codex will add after the deployment files are ready

```dotenv
APP_ENV=development
DEMO_MODE=true

TEMPORAL_ADDRESS=
TEMPORAL_NAMESPACE=
TEMPORAL_API_KEY=
TEMPORAL_TLS=true

SUPABASE_URL=https://fszoesmasryrwqrpevgz.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=

RAW_AUDIO_RETENTION_HOURS=24
FAILED_AUDIO_RETENTION_HOURS=72
DERIVED_AUDIO_RETENTION_HOURS=168
```

Provider keys will be added only after their adapters are implemented.

### Record safely

- Railway project name or ID
- Environment name
- Service name
- GitHub access granted only to `note-kb`: yes/no
- App Sleep disabled: yes/no
- Billing alert or hard limit

## 8. Modal: create burst-compute access

Modal will run bounded media jobs such as FFmpeg normalization, OCR, document
conversion, and later GPU-heavy diarization or separation. It is not the
always-on Temporal Worker host.

**Activation gate:** create the Workspace and deployment identity when the media
function is ready to deploy. The current normalization design receives
short-lived download/upload URLs and therefore needs no direct Supabase
credential.

### Your actions

1. Create a [Modal](https://modal.com/) account.
2. Create or select a Workspace named `lattice-dev`.
3. If using a shared Workspace, create a Service User named
   `lattice-worker-dev`.
4. If using a personal Workspace, create a dedicated API token for this project.
5. Save the displayed `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`; the secret is
   shown only once.
6. Create a restricted development Environment.
7. Give the Service User **Contributor** access only to that Environment.
8. Do not add Supabase or Temporal credentials to the current signed-URL media
   function.
9. When the pyannote adapter is implemented, create Modal Secret
   `lattice-worker-secrets` containing only `HUGGINGFACE_TOKEN`.

Official references:

- [Modal Workspaces](https://modal.com/docs/guide/workspaces)
- [Service Users](https://modal.com/docs/guide/service-users)
- [Secrets](https://modal.com/docs/guide/secrets)

### Local variables

```dotenv
MODAL_TOKEN_ID=
MODAL_TOKEN_SECRET=
```

### Record safely

- Workspace name
- Personal token or Service User
- `lattice-worker-secrets` exists: yes/no
- Local token configured: yes/no

## 9. Soniox: create the speech-to-text project

Soniox is the selected first ASR provider. Do not create ElevenLabs or Mistral
accounts yet.

The Worker adapter is implemented and selected locally. A June 21, 2026 live
application run passed upload, transcription, diarization, cleanup, and
database persistence.

### Your actions

1. Create a [Soniox Console](https://console.soniox.com/) account.
2. Create a project named `lattice-dev`.
3. Add billing with a low development budget or alert if required.
4. Create one project API key named `lattice-worker-dev`.
5. Store it as:

   ```dotenv
   SONIOX_API_KEY=
   ```

6. Keep it server-only in the Worker host.
7. Do not place the permanent key in a browser. If live browser transcription
   is built later, the server will mint short-lived temporary keys.

Soniox API keys are project-scoped. Use synthetic fixtures until its current
retention and training terms are reviewed for private lecture material.

Official references:

- [Soniox STT quick start](https://soniox.com/docs/stt/get-started)
- [Temporary API keys](https://soniox.com/docs/api-reference/auth/create_temporary_api_key)

### Record safely

- Soniox project name
- API key stored locally: yes/no
- Billing enabled: yes/no

## 10. OpenAI: create the structured-generation key

OpenAI is the selected provider for turn classification, transcript
correction, note generation, and study-material generation. The Worker uses
the Responses API with JSON Schema structured outputs.

The configured key was rejected with HTTP 401 on June 20, 2026. Replace it
before running the real-provider pipeline.

### Your actions

1. Open the [OpenAI API platform](https://platform.openai.com/).
2. Create or select a development project named `lattice-dev`.
3. Add billing and a conservative project budget.
4. Create one project API key named `lattice-worker-dev`.
5. Store it as:

   ```dotenv
   OPENAI_API_KEY=
   ```

6. Keep it Worker-only. Do not use it in `NEXT_PUBLIC_*` variables or browser
   code.
7. Revoke the rejected key after confirming the replacement works.

Official references:

- [OpenAI API keys](https://platform.openai.com/api-keys)
- [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create/)
- [Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)

### Record safely

- OpenAI project name
- Billing enabled: yes/no
- Replacement key stored locally: yes/no
- Live structured-output probe passed: yes/no

## 11. Voyage AI: create retrieval credentials

Voyage AI is the selected initial provider for both embeddings and reranking.
Do not create a Cohere account yet.

The embedding and reranking adapters are implemented. A June 20, 2026 live
probe successfully returned a 1024-dimensional `voyage-4` embedding.

### Your actions

1. Create a [Voyage AI](https://dash.voyageai.com/) account.
2. Create an API key for `lattice-worker-dev`.
3. Add billing or usage alerts if prompted.
4. Store it as:

   ```dotenv
   VOYAGE_API_KEY=
   ```

5. Keep it Worker-only.

The configured defaults are `voyage-4` at 1024 dimensions and
`rerank-2.5-lite`. The Supabase vector column and hybrid-search function use
the same 1024-dimensional shape.

Official references:

- [Voyage introduction](https://docs.voyageai.com/docs/introduction)
- [Voyage quick start](https://docs.voyageai.com/docs/quickstart-tutorial)
- [Voyage rerankers](https://docs.voyageai.com/docs/reranker)

### Record safely

- API key stored locally: yes/no
- Billing configured: yes/no

## 12. Hugging Face: accept pyannote model access

The `pyannote.audio` library is open source, but the selected pretrained model
weights are gated on Hugging Face. A token is normally needed once to accept
the model terms and download the weights. Cached or vendored weights can then
run without ongoing Hugging Face API access.

The standard application path uses Soniox speaker diarization and does not
require Hugging Face or pyannote.

**Activation gate:** create the token when the pyannote Modal image is being
built. Acceptance of gated-model terms is tied to the account that will own the
token.

### Your actions

1. Create a [Hugging Face](https://huggingface.co/) account.
2. While signed in, accept the conditions for
   [`pyannote/speaker-diarization-community-1`](https://huggingface.co/pyannote/speaker-diarization-community-1).
3. Create a **fine-grained** token named `lattice-modal-dev`.
4. Grant only read access to public gated model repositories you can access.
5. Do not grant write access.
6. Store it as:

   ```dotenv
   HUGGINGFACE_TOKEN=
   ```

7. Add the token to Modal Secret `lattice-worker-secrets`.

Gated model approval is attached to the individual Hugging Face user who
accepted the terms.

Official references:

- [Hugging Face access tokens](https://huggingface.co/docs/hub/security-tokens)
- [pyannote community pipeline](https://github.com/pyannote/pyannote-audio)

### Record safely

- Model terms accepted: yes/no
- Fine-grained read token stored: yes/no
- Token added to Modal Secret: yes/no

## 13. Domain and Resend: production Auth email

Supabase's built-in email sender is limited to two messages per hour and is
best-effort. A custom SMTP provider is required before external authentication
testing.

**Activation gate:** configure this after the authentication UI and callback
routes exist, but before inviting external users.

### 13.1 Domain and DNS

Use an existing domain if you control one. Otherwise register a domain with any
registrar that gives you DNS control.

Create a dedicated sending subdomain such as:

```text
auth.example.com
```

Using a subdomain isolates email reputation from the root domain.

### 13.2 Resend

1. Create a [Resend](https://resend.com/) account.
2. Add `auth.example.com` under **Domains**.
3. Add all generated DKIM, SPF, and required MX records at your DNS provider.
4. Wait until Resend reports the domain as verified.
5. Create API key `lattice-supabase-auth-dev`.
6. Select **Sending access**, not Full access.
7. Restrict the key to the verified sending domain.
8. Keep open and click tracking disabled for authentication emails.

Official references:

- [Add and verify a Resend domain](https://resend.com/docs/add-a-domain)
- [Create a restricted API key](https://resend.com/docs/create-an-api-key)
- [Supabase SMTP through Resend](https://resend.com/docs/send-with-supabase-smtp)

### 13.3 Configure Supabase SMTP

In Supabase:

1. Open **Authentication → Email → SMTP Settings**.
2. Enable custom SMTP.
3. Use:

   ```text
   Host: smtp.resend.com
   Port: 465
   Username: resend
   Password: <Resend API key>
   Sender email: auth@auth.example.com
   Sender name: Lattice
   ```

4. Send a test confirmation email.

The Resend key can remain only inside the Supabase SMTP configuration. It does
not need to be added to the application environment unless Lattice later sends
non-auth transactional email itself.

### Record safely

- Domain and DNS provider
- Sending subdomain
- Resend domain verified: yes/no
- Restricted sending key created: yes/no
- Supabase SMTP test passed: yes/no

## 14. Sentry: create monitoring projects

Monitoring is required before external testers, but creating the account now
prevents deployment work from blocking later.

**Activation gate:** the SDKs are not installed yet. Create the projects when
monitoring integration begins or immediately before external testing.

### Your actions

1. Create a [Sentry](https://sentry.io/) account and organization named
   `lattice`.
2. The free Developer plan is sufficient initially.
3. Create project `lattice-web` using the **Next.js** platform.
4. Create project `lattice-worker` using the **Python** platform.
5. Copy each project's DSN.
6. Under each project, open **Security & Privacy**:
   - Prevent storage of IP addresses.
   - Leave default PII collection disabled.
   - Add scrub rules for authorization headers, cookies, transcript text,
     filenames, prompts, model outputs, and signed URLs.
7. Do not enable Session Replay until privacy behavior is deliberately designed.
8. Set low tracing and log quotas when Codex installs the SDKs.

DSNs permit event submission but not read access. They are configuration rather
than administrative credentials, but should still be managed through hosted
environment variables.

Planned placement:

```dotenv
# Vercel web project; DSNs are public event-ingestion endpoints.
NEXT_PUBLIC_SENTRY_DSN=

# Railway Worker and local Worker only.
SENTRY_DSN=
```

Do not create a Sentry organization auth token yet. A narrowly scoped build
token may be required later for source-map upload; runtime error submission
needs only the DSN.

Official references:

- [Create a Sentry project](https://docs.sentry.io/product/sentry-basics/integrate-frontend/create-new-project/)
- [Next.js SDK](https://docs.sentry.io/platforms/javascript/guides/nextjs/)
- [Python SDK](https://docs.sentry.io/platforms/python/)
- [DSNs](https://docs.sentry.io/concepts/key-terms/dsn-explainer/)

### Record safely

- Sentry organization slug
- `lattice-web` project slug and DSN stored
- `lattice-worker` project slug and DSN stored
- IP storage disabled: yes/no
- PII collection disabled: yes/no

## 15. Services not needed yet

Do not create or configure these until evaluation data shows that the selected
baseline is inadequate:

| Service | Reserved variable | Why it is deferred |
| --- | --- | --- |
| ElevenLabs | `ELEVENLABS_API_KEY` | Alternative ASR candidate to Soniox |
| Mistral/Voxtral | `MISTRAL_API_KEY` | Alternative ASR or multimodal candidate |
| Anthropic | `ANTHROPIC_API_KEY` | Alternative generation/adjudication provider |
| OpenAI | `OPENAI_API_KEY` | Alternative generation, embedding, or transcription provider |
| Cohere | `COHERE_API_KEY` | Alternative reranking provider |
| pyannoteAI paid API | None | Open-source pyannote on Modal is the initial path |
| AWS, Azure, or GCP compute | None | Railway and Modal cover the initial deployment |
| Docker Hub | None | Railway can build from the GitHub repository |
| Redis | None | Temporal and Postgres queues already provide orchestration paths |
| Google/GitHub OAuth apps | None | Email authentication is the first Auth flow |
| Twilio | None | Phone authentication is not in the first release |
| Apple/Google developer accounts | None | Mobile clients are deferred |
| Stripe | None | Billing and subscriptions are not yet part of the product |

The unused environment-variable placeholders remain available for future
benchmark-driven provider changes, but they should stay blank.

### Provider routing configuration

Keep every provider selector on `demo` until its corresponding adapter is
registered in `build_registry()` and passes the evaluation suite:

```dotenv
SPEECH_PRIMARY_PROVIDER=demo
SPEECH_ESCALATION_PROVIDER=demo

LLM_ECONOMY_PROVIDER=demo
LLM_SYNTHESIS_PROVIDER=demo
LLM_ADJUDICATION_PROVIDER=demo

EMBEDDING_PROVIDER=demo
RERANK_PROVIDER=demo
```

Changing a selector to an unregistered name fails at runtime; adding a key
alone does not activate that provider.

## 16. Safe completion report

After completing the steps, report this checklist without any secret values:

```text
VERCEL
- GitHub login connection: done / blocked
- note-kb repository connected: yes / no
- deployment URL:

SUPABASE
- lattice-worker-dev secret key stored locally: yes / no
- DATABASE_URL mode: direct / session-pooler
- current plan: Free / Pro

TEMPORAL CLOUD
- Service Account:
- Namespace permission: Write / other
- API key stored locally: yes / no
- expiry date:

RAILWAY
- project:
- environment:
- service:
- GitHub repo access is selected-repo-only: yes / no
- App Sleep disabled: yes / no
- usage alert or hard limit:

MODAL
- workspace:
- credential type: personal token / service user
- local token configured: yes / no
- lattice-worker-secrets created: yes / no

SONIOX
- project:
- key stored locally: yes / no
- billing configured: yes / no

GEMINI
- Google project ID:
- paid tier enabled: yes / no
- key stored locally: yes / no
- budget alert: yes / no

VOYAGE
- key stored locally: yes / no
- billing configured: yes / no

HUGGING FACE
- pyannote terms accepted: yes / no
- fine-grained read token stored: yes / no
- token added to Modal: yes / no

EMAIL
- domain:
- Resend sending domain:
- domain verified: yes / no
- restricted sending key created: yes / no
- Supabase SMTP test: passed / failed

SENTRY
- organization:
- web project:
- worker project:
- DSNs stored: yes / no
- IP and PII protections configured: yes / no
```

## 17. What Codex will do after the checklist is complete

Once you report completion, Codex can perform the remaining repository and
service configuration:

1. Replace the development-only Auth bootstrap with production account,
   recovery, and callback routes.
2. Configure Vercel project variables and Auth redirect URLs.
3. Connect generated live notes, concepts, clips, and study artifacts to the
   full lecture renderer.
4. Upgrade signed uploads to resumable uploads for large recordings.
5. Add the dedicated Temporal Worker Dockerfile and Railway deployment.
6. Connect API processing requests to Temporal Cloud.
7. Persist generated note, graph, study, clip, and artifact-version records.
8. Add OpenAI API project quota, then rerun the real-provider Worker smoke
   test. Soniox and Voyage are already live-verified. Add pyannote only if an
   offline diarization fallback is required.
9. Deploy and test Modal media functions.
10. Install Sentry with strict transcript and prompt scrubbing.
11. Build the evaluation fixtures and provider-routing benchmarks.
12. Keep demo mode available only as the deterministic sample/evaluation path.

For Temporal implementation details, see
[Temporal Cloud setup](./temporal-setup.md). Current verified state is tracked
in [Setup status](./setup-status.md).
