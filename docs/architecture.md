# Architecture

## Runtime topology

```mermaid
flowchart TB
    subgraph Device["User device"]
        Web["Next.js PWA"]
        Mobile["Future Expo client"]
        OPFS[("OPFS / app filesystem\nlocalized clips")]
        IDB[("IndexedDB\nclip manifests")]
    end

    subgraph Edge["Application plane"]
        Routes["Versioned API routes"]
        Auth["Supabase Auth + RLS"]
        Render["Semantic note renderer"]
        Query["Grounded query service"]
    end

    subgraph Durable["Durable processing"]
        Temporal["Temporal Cloud\nlecture-processing queue"]
        Worker["Cloud container worker\nidempotent orchestration activities"]
        Burst["Modal burst functions\nFFmpeg / OCR / overlap recovery"]
        Router["Capability + cost router"]
    end

    subgraph Capabilities["Replaceable capability providers"]
        STT["Speech recognition"]
        Diar["Diarization / alignment"]
        Sep["Targeted separation"]
        OCR["OCR / document extraction"]
        LLM["Language + multimodal models"]
        Verify["SymPy / code / schema validators"]
    end

    subgraph Persistence["Workspace-scoped persistence"]
        PG[("PostgreSQL\nsource + artifact ledger")]
        Vector[("pgvector + full text")]
        Graph[("Concept + mastery adjacency")]
        Objects[("Private object storage")]
        Usage[("Model usage + provenance")]
    end

    Web <--> Routes
    Mobile <--> Routes
    Web <--> OPFS
    Web <--> IDB
    Routes --> Auth
    Routes --> Render
    Routes --> Query
    Routes --> Temporal
    Temporal --> Worker
    Worker --> Router
    Worker --> Burst
    Burst --> Diar
    Burst --> Sep
    Burst --> OCR
    Router --> STT
    Router --> LLM
    Worker --> Verify
    Worker <--> Objects
    Burst <--> Objects
    Worker --> PG
    Query --> Vector
    Query --> Graph
    Query --> PG
    Render --> PG
    PG --- Vector
    PG --- Graph
    Worker --> Usage
```

The API never depends on one model vendor. Provider selection occurs in the
worker using capability requirements, measured quality, latency, and cost.

The browser and future mobile application never perform transcription,
diarization, OCR, separation, embedding, or language-model inference on the
user's GPU. Hosted APIs handle the normal path. Short-lived cloud containers
handle deterministic media work and the small fraction of difficult regions
that need specialized compute. Device storage is used only for offline notes and
localized audio clips.

## Evidence and artifact flow

```mermaid
flowchart LR
    Source["Immutable source asset\nhash + version"] --> Evidence["Evidence transcript\nprovider output unchanged"]
    Evidence --> Corrected["Corrected transcript\nrevision ledger"]
    Evidence --> Focused["Professor-focused view\nvisibility decisions"]
    Corrected --> Focused

    Evidence --> Overlap{"Obscured region?"}
    Overlap -->|No| Notes["Semantic NoteDocument"]
    Overlap -->|Yes| Recover["Separation + candidate ASR"]
    Recover --> Decision{"Evidence adjudication"}
    Decision -->|Waveform supports words| Recovered["RECOVERED_AUDIO"]
    Decision -->|Acoustic candidates support correction| ASR["CORRECTED_ASR"]
    Decision -->|Only context supports meaning| Semantic["SEMANTIC_RECONSTRUCTION"]
    Decision -->|Insufficient support| Unknown["UNRECOVERABLE"]

    Recovered --> Corrected
    ASR --> Corrected
    Semantic --> Focused
    Unknown --> Focused
    Focused --> Notes
    Notes --> Export["HTML / PDF / Markdown\nDOCX / PPTX / XLSX / Anki"]
    Notes --> Study["Exercises / flashcards / mastery"]
```

The source ledger is authoritative. Generated artifacts point backward through
`citations`, `transcript_revisions`, and `artifact_versions`.

## Durable lecture workflow

```mermaid
stateDiagram-v2
    [*] --> validate_sources
    validate_sources --> normalize_media
    normalize_media --> transcribe
    transcribe --> diarize
    diarize --> infer_professor
    infer_professor --> align_multimodal_timeline
    align_multimodal_timeline --> classify_turns
    classify_turns --> recover_interruptions
    recover_interruptions --> correct_transcript
    correct_transcript --> update_course_model
    update_course_model --> generate_notes
    generate_notes --> generate_study_materials
    generate_study_materials --> generate_clips
    generate_clips --> publish
    publish --> cleanup_raw_media
    cleanup_raw_media --> [*]

    state "Any stage" as Any
    Any --> retry: retryable provider/compute failure
    retry --> Any: bounded backoff
    Any --> failed: non-retryable or exhausted
```

Each stage is a Temporal activity and writes a `processing_stage_attempts`
record. A small cloud container continuously polls the Temporal task queue;
heavy operations are dispatched to burst functions rather than running on that
container. Stages must be idempotent against `(processing_run_id, stage_name,
input_version)`.

## Retrieval plan

```mermaid
flowchart TB
    Q["Question + explicit mode"] --> Scope["Workspace/course/lecture scope"]
    Scope --> Lex["Postgres full-text candidates"]
    Scope --> Vec["pgvector candidates"]
    Scope --> Graph["Concept, prerequisite, temporal paths"]
    Scope --> Timeline["Timestamp / slide / page lookup"]
    Scope --> Mastery["Optional student mastery overlay"]

    Lex --> Fuse["Reciprocal-rank fusion"]
    Vec --> Fuse
    Graph --> Expand["Bounded graph expansion"]
    Timeline --> Expand
    Fuse --> Rerank["Cross-encoder or model rerank"]
    Expand --> Rerank
    Mastery --> Compose["Mode-specific answer composition"]
    Rerank --> Compose
    Compose --> Validate["Citation + claim validation"]
    Validate --> Answer["Answer, confidence, limitations,\nevidence, clips, follow-ups"]
```

Objective course knowledge and student mastery remain separate. Personalization
may change explanation and study order, but never source facts.

## Main module boundaries

| Boundary | Responsibility |
|---|---|
| `packages/contracts` | Public schemas and versioned cross-service contracts |
| `packages/note-schema` | Semantic note rendering with reconstruction labeling |
| `apps/web` | PWA, API boundary, local clip manifests, accessible themes |
| `services/workflow` | Framework-neutral workflow rules and professor scoring |
| `services/worker` | Cloud orchestration, provider adapters, Modal jobs, adjudication, routing |
| `supabase/migrations` | Ledger, graph, vector retrieval, RLS, retention |

## Security model

- Every user-owned table is scoped by `workspace_id`.
- Database RLS is the final authorization boundary.
- Worker-owned generated tables are read-only to browser/mobile sessions.
- Mastery and study events are visible only to their owning student.
- Storage objects are stored under a workspace-prefixed path.
- Raw and derived audio buckets are private and time-limited.
- Voice embeddings are optional, encrypted, revocable, and course-scoped.
- Logs contain IDs and metrics, not transcript text or model secrets.
- Generated claims retain provider, model, prompt/schema, input hash, and
  evidence references.
