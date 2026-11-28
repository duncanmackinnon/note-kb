# Vercel recruiter demo deployment guide

This guide deploys the public recruiter-facing demo of Note Tool. It is intentionally
scoped to the deterministic demo experience: source clips, transcript layers,
evidence-linked notes, and the handwriting notebook. It does not deploy the live
Supabase ingestion/worker pipeline.

## What this demo includes

- Next.js web app deployed from this monorepo.
- Static CS230 demo data and bundled public audio clips.
- Interactive transcript, study, evidence, and handwriting-notebook surfaces.
- No production database writes.
- No provider API calls.
- No worker, queue, Temporal, Modal, Supabase service-role, or model-provider
  credentials.

## Local release check

Run these from the repository root before pushing the branch you want Vercel to
deploy:

```powershell
corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @note-kb/web lint
corepack pnpm --filter @note-kb/web typecheck
corepack pnpm --filter @note-kb/web test
corepack pnpm --filter @note-kb/web build
```

The deployment branch should not contain `.env`, `.env.local`, runtime logs, or
local generated folders.

## Vercel project settings

Import the Git repository into Vercel as a new project.

Use the repository root as the Vercel root directory. The checked-in
`vercel.json` controls the monorepo build:

```json
{
  "framework": "nextjs",
  "installCommand": "pnpm install --frozen-lockfile",
  "buildCommand": "pnpm --filter @note-kb/web build",
  "devCommand": "pnpm --filter @note-kb/web dev",
  "outputDirectory": "apps/web/.next"
}
```

If the dashboard asks for equivalent values, use:

- Framework preset: `Next.js`
- Root directory: repository root
- Install command: `pnpm install --frozen-lockfile`
- Build command: `pnpm --filter @note-kb/web build`
- Output directory: `apps/web/.next`

## Environment variables

Set these for Production. Set the same values for Preview if you want preview
branches to behave like the recruiter demo.

```env
APP_ENV=production
DEMO_MODE=true
NEXT_PUBLIC_APP_URL=https://your-vercel-demo-domain.vercel.app
```

Do not add these to the recruiter demo project:

- `SUPABASE_SERVICE_ROLE_KEY`
- `DATABASE_URL`
- `TEMPORAL_*`
- `MODAL_TOKEN_ID`
- `MODAL_TOKEN_SECRET`
- `SONIOX_API_KEY`
- `OPENAI_API_KEY`
- `VOYAGE_API_KEY`
- `ANTHROPIC_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`
- `MISTRAL_API_KEY`
- `ELEVENLABS_API_KEY`
- `HUGGINGFACE_TOKEN`
- `COHERE_API_KEY`
- `SENTRY_DSN`

Supabase public variables are not required when `DEMO_MODE=true`; the middleware
skips session refresh in demo mode. If you later deploy the live app, create a
separate Vercel project or environment and wire the live credentials there.

## Deploy flow

1. Push the cleaned branch to GitHub.
2. In Vercel, select **New Project** and import the repository.
3. Confirm the settings above.
4. Add the three demo environment variables.
5. Click **Deploy**.
6. After the first deployment succeeds, assign a clean domain or keep the Vercel
   generated URL.

Vercel creates preview deployments for branch pushes and production deployments
from the production branch. Environment-variable edits apply only to new
deployments, so redeploy after changing env values.

## Post-deploy smoke test

Open the production URL in a clean browser profile or incognito window.

Verify:

- The tab title says `Note KB: Lecture Notebook & Grounded Study Workspace`.
- The page does not show old prototype names, raw local test titles, local file
  names, or local workspace seed data.
- The hero loads without requiring login.
- The three source clips render audio controls and can play.
- Writing in the notebook creates ink strokes without console errors.
- Switching between notebook, transcript, and study panels works.
- Transcript layers switch between evidence, corrected, and focused text.
- There are no hydration mismatch errors in a clean browser profile.

If hydration warnings appear only in your normal browser profile and mention
extension-injected attributes, retest in incognito with extensions disabled before
treating it as an app issue.

## Recruiter sharing checklist

- Use the production URL, not a localhost/LAN URL.
- Use the deterministic demo mode URL as the main link.
- Keep the live processing pipeline out of this deployment.
- Include a short note in your portfolio/readme that the public demo is
  intentionally static and that live transcription/upload processing runs in the
  local/private environment.

## References

- Vercel Git deployments: https://vercel.com/docs/git
- Vercel environment variables: https://vercel.com/docs/environment-variables
- Vercel project configuration: https://vercel.com/docs/project-configuration
- Next.js on Vercel: https://vercel.com/docs/frameworks/full-stack/nextjs
