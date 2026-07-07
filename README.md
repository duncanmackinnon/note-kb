# Note Tool

Note Tool is an evidence-first lecture note system. It keeps raw evidence,
corrected text, and professor-focused reading material separate; reconstructs
obscured regions without presenting inference as recorded speech; links notes to
audio and visual evidence; and builds course and student-mastery graphs.

The repository currently contains a production-shaped foundation and an
end-to-end advanced demo:

- Next.js workspace with three transcript layers, reconstruction inspection,
  semantic notes, theme switching, concept graph, local clip manifests, grounded
  query modes, and study planning.
- Versioned TypeScript contracts and semantic note rendering.
- PostgreSQL/pgvector schema, hybrid search, provenance ledger, graph tables,
  retention functions, storage policies, and workspace RLS.
- Durable Temporal workflow boundary and a typed Python worker with provider
  adapters, cloud media operations, professor inference, reconstruction
  adjudication, and cost-aware model routing.
- Tests and CI for TypeScript and Python.

Provider credentials are not required for demo mode. Real transcription,
diarization, separation, OCR, language-model, and export adapters remain
deliberately isolated behind worker interfaces.

## Run the web workspace

Prerequisites: Node.js 24 with Corepack. The repository pins pnpm 10. No GPU is
required.

```powershell
corepack enable
corepack pnpm install
Copy-Item .env.example .env.local
corepack pnpm dev
```

Open `http://localhost:3000`. `DEMO_MODE=true` is the default.

## Run worker checks

Prerequisites: Python 3.12 and `uv`.

```powershell
Set-Location services/worker
uv sync --extra dev
uv run pytest
uv run ruff check .
uv run mypy
```

Run a demo pipeline:

```powershell
uv run note-kb-worker process .\sample.wav
```

Without local FFmpeg, demo mode skips media normalization and continues with the
demo speech provider. Production normalization runs in cloud compute.

## Documentation

- [Architecture](docs/architecture.md)
- [External accounts and credentials setup](docs/setup.md)
- [Temporal Cloud setup](docs/temporal-setup.md)
- [Vercel recruiter demo deployment](docs/vercel-recruiter-demo.md)
- [Current setup status](docs/setup-status.md)
- [Evaluation and release gates](docs/evaluation.md)
- [Implementation status](docs/implementation-status.md)

## Safety boundary

`SEMANTIC_RECONSTRUCTION` is never rendered as a quote or silently merged into
the evidence transcript. No synthetic replacement audio is generated.
