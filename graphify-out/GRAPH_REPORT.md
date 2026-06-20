# Graph Report - .  (2026-06-18)

## Corpus Check
- Corpus is ~21,076 words - fits in a single context window. You may not need a graph.

## Summary
- 539 nodes · 837 edges · 42 communities (36 shown, 6 thin omitted)
- Extraction: 80% EXTRACTED · 20% INFERRED · 0% AMBIGUOUS · INFERRED: 166 edges (avg confidence: 0.57)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Lecture Processing Pipeline|Lecture Processing Pipeline]]
- [[_COMMUNITY_Lecture Workspace UI|Lecture Workspace UI]]
- [[_COMMUNITY_AI Provider Interfaces|AI Provider Interfaces]]
- [[_COMMUNITY_Shared API Contracts|Shared API Contracts]]
- [[_COMMUNITY_Evidence Domain Models|Evidence Domain Models]]
- [[_COMMUNITY_Web App Dependencies|Web App Dependencies]]
- [[_COMMUNITY_Demo Data APIs|Demo Data APIs]]
- [[_COMMUNITY_Turbo Build Tasks|Turbo Build Tasks]]
- [[_COMMUNITY_Root Workspace Scripts|Root Workspace Scripts]]
- [[_COMMUNITY_Base TypeScript Config|Base TypeScript Config]]
- [[_COMMUNITY_Repository Query Layer|Repository Query Layer]]
- [[_COMMUNITY_Workflow Package Config|Workflow Package Config]]
- [[_COMMUNITY_Contracts Package Config|Contracts Package Config]]
- [[_COMMUNITY_Note Schema Package|Note Schema Package]]
- [[_COMMUNITY_Temporal Workflow Logic|Temporal Workflow Logic]]
- [[_COMMUNITY_Media Processing Tools|Media Processing Tools]]
- [[_COMMUNITY_Setup and Demo Status|Setup and Demo Status]]
- [[_COMMUNITY_Web TypeScript Config|Web TypeScript Config]]
- [[_COMMUNITY_Monorepo Dependency Management|Monorepo Dependency Management]]
- [[_COMMUNITY_Evidence Integrity Policy|Evidence Integrity Policy]]
- [[_COMMUNITY_CI and Workspace Security|CI and Workspace Security]]
- [[_COMMUNITY_Provider Routing Strategy|Provider Routing Strategy]]
- [[_COMMUNITY_Model Cost Routing|Model Cost Routing]]
- [[_COMMUNITY_Vercel Deployment Config|Vercel Deployment Config]]
- [[_COMMUNITY_Contracts TypeScript Config|Contracts TypeScript Config]]
- [[_COMMUNITY_Evaluation and Fixtures|Evaluation and Fixtures]]
- [[_COMMUNITY_Note Schema TS Config|Note Schema TS Config]]
- [[_COMMUNITY_Workflow TS Config|Workflow TS Config]]
- [[_COMMUNITY_Web Root Layout|Web Root Layout]]
- [[_COMMUNITY_Lecture Collection API|Lecture Collection API]]
- [[_COMMUNITY_Transcript API|Transcript API]]
- [[_COMMUNITY_Clip API|Clip API]]
- [[_COMMUNITY_Notes API|Notes API]]
- [[_COMMUNITY_Grounded Personalization|Grounded Personalization]]
- [[_COMMUNITY_Durable Workflow Design|Durable Workflow Design]]
- [[_COMMUNITY_Worker Package Metadata|Worker Package Metadata]]
- [[_COMMUNITY_Next.js Configuration|Next.js Configuration]]

## God Nodes (most connected - your core abstractions)
1. `LecturePipeline` - 28 edges
2. `LectureJob` - 26 edges
3. `SpeechResult` - 20 edges
4. `StrictModel` - 17 edges
5. `compilerOptions` - 17 edges
6. `scripts` - 14 edges
7. `SpeechWord` - 12 edges
8. `SpeechSegment` - 12 edges
9. `StageArtifact` - 11 edges
10. `ProviderRegistry` - 11 edges

## Surprising Connections (you probably didn't know these)
- `Evidence and Uncertainty Review` --semantically_similar_to--> `Reconstruction Confusion Matrix`  [INFERRED] [semantically similar]
  .github/pull_request_template.md → docs/evaluation.md
- `Evidence and Uncertainty Review` --semantically_similar_to--> `Reconstruction Safety Boundary`  [INFERRED] [semantically similar]
  .github/pull_request_template.md → README.md
- `Evidence-First Lecture Intelligence` --semantically_similar_to--> `Authoritative Source and Artifact Ledger`  [INFERRED] [semantically similar]
  README.md → docs/architecture.md
- `Credential-Gated Production Adapters` --semantically_similar_to--> `Provider Adapter Isolation`  [INFERRED] [semantically similar]
  docs/implementation-status.md → README.md
- `Encrypted Private Lecture Fixture Policy` --semantically_similar_to--> `Private Fixture Storage Policy`  [INFERRED] [semantically similar]
  evals/README.md → docs/evaluation.md

## Import Cycles
- 1-file cycle: `packages/note-schema/src/index.ts -> packages/note-schema/src/index.ts`
- 1-file cycle: `services/workflow/src/index.ts -> services/workflow/src/index.ts`

## Hyperedges (group relationships)
- **Evidence Integrity Lifecycle** — readme_evidence_first_lecture_intelligence, docs_architecture_source_ledger, docs_evaluation_reconstruction_confusion_matrix, _github_pull_request_template_evidence_uncertainty_review [INFERRED 0.85]
- **Release Assurance System** — _github_pull_request_template_verification_gates, workflows_ci_continuous_integration, docs_evaluation_evaluation_release_gates [INFERRED 0.95]
- **Cloud Processing Boundary** — docs_architecture_cloud_compute_boundary, docs_setup_cloud_compute_strategy, docs_implementation_status_credential_gated_adapters, docs_setup_status_intentionally_omitted_local_tools [INFERRED 0.85]

## Communities (42 total, 6 thin omitted)

### Community 0 - "Lecture Processing Pipeline"
Cohesion: 0.10
Nodes (42): Argument, BaseSettings, Connection, help, build_registry(), doctor(), process(), queue_worker() (+34 more)

### Community 1 - "Lecture Workspace UI"
Cohesion: 0.07
Nodes (27): ClipRow(), LectureWorkspace(), MainView, NoteBlockView(), queryModes, DemoWorkspace, fileNameForClip(), getClipManifest() (+19 more)

### Community 2 - "AI Provider Interfaces"
Cohesion: 0.11
Nodes (21): SpeechResult, SpeechSegment, SpeechWord, Protocol, ProviderFactory, EmbeddingProvider, LanguageModelProvider, RerankProvider (+13 more)

### Community 3 - "Shared API Contracts"
Cohesion: 0.06
Nodes (30): audioClipManifestSchema, citedBlockFields, ConceptEdgeKind, conceptEdgeKindSchema, conceptEdgeSchema, ConceptKind, conceptKindSchema, conceptSchema (+22 more)

### Community 4 - "Evidence Domain Models"
Cohesion: 0.23
Nodes (24): BaseModel, EvidenceReference, EvidenceReference, ProfessorInference, ReconstructionCandidate, ReconstructionKind, ReconstructionResult, SpeakerFeatures (+16 more)

### Community 5 - "Web App Dependencies"
Cohesion: 0.07
Nodes (27): dependencies, lucide-react, next, @note-kb/contracts, @note-kb/note-schema, react, react-dom, @supabase/supabase-js (+19 more)

### Community 6 - "Demo Data APIs"
Cohesion: 0.11
Nodes (14): demoClips, demoConceptEdges, demoConcepts, demoLecture, demoMastery, demoNotes, demoTranscript, AudioClipManifest (+6 more)

### Community 7 - "Turbo Build Tasks"
Cohesion: 0.09
Nodes (22): devDependencies, prettier, supabase, turbo, @types/node, typescript, vitest, dependsOn (+14 more)

### Community 8 - "Root Workspace Scripts"
Cohesion: 0.10
Nodes (20): engines, node, name, packageManager, private, scripts, build, check (+12 more)

### Community 9 - "Base TypeScript Config"
Cohesion: 0.11
Nodes (17): compilerOptions, declaration, declarationMap, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, isolatedModules, lib (+9 more)

### Community 10 - "Repository Query Layer"
Cohesion: 0.18
Nodes (11): GET(), answerQuery(), getConceptGraph(), getStudyQueue(), timestampEvidence(), POST(), QueryRequest, queryRequestSchema (+3 more)

### Community 11 - "Workflow Package Config"
Cohesion: 0.12
Nodes (16): dependencies, @note-kb/contracts, zod, devDependencies, typescript, vitest, exports, name (+8 more)

### Community 12 - "Contracts Package Config"
Cohesion: 0.12
Nodes (15): dependencies, zod, devDependencies, typescript, vitest, exports, name, private (+7 more)

### Community 13 - "Note Schema Package"
Cohesion: 0.12
Nodes (15): dependencies, @note-kb/contracts, devDependencies, typescript, vitest, exports, name, private (+7 more)

### Community 14 - "Temporal Workflow Logic"
Cohesion: 0.14
Nodes (10): inferProfessor(), LectureProcessingActivities, LectureWorkflowStage, lectureWorkflowStages, ProfessorInference, SpeakerFeatures, SpeakerRole, StageResult (+2 more)

### Community 15 - "Media Processing Tools"
Cohesion: 0.22
Nodes (12): cloud_runtime_probe(), normalize_media_from_signed_urls(), Normalize media entirely in cloud compute using short-lived signed URLs., Deployment smoke test; it does not require local media or GPU hardware., cut_clip(), inspect_media(), MediaToolUnavailable, normalize_audio() (+4 more)

### Community 16 - "Setup and Demo Status"
Cohesion: 0.20
Nodes (11): Implemented Production-Shaped Foundation, Current Non-Production Boundaries, Infrastructure and Account Setup Sequence, Local Development Prerequisites, External Account and Secret Blockers, Completed Local Setup, Temporal Cloud Worker Deployment, Web Delivery and Privacy-Aware Observability (+3 more)

### Community 17 - "Web TypeScript Config"
Cohesion: 0.18
Nodes (10): compilerOptions, incremental, jsx, noEmit, paths, plugins, exclude, extends (+2 more)

### Community 18 - "Monorepo Dependency Management"
Cohesion: 0.20
Nodes (10): Dependency Update Configuration, Weekly GitHub Actions Updates, Weekly npm Dependency Updates, Weekly Python Worker Dependency Updates, Main Module Boundaries, Credential-Gated Production Adapters, Stable Isolated Extension Points, pnpm Monorepo Package Scope (+2 more)

### Community 19 - "Evidence Integrity Policy"
Cohesion: 0.20
Nodes (10): Evidence and Uncertainty Review, Pull Request Review Template, Evidence and Artifact Flow, Reconstruction Evidence Classification, Authoritative Source and Artifact Ledger, Overclaiming Is Release-Blocking, Reconstruction Confusion Matrix, Production Readiness Checks (+2 more)

### Community 20 - "CI and Workspace Security"
Cohesion: 0.22
Nodes (10): Pull Request Verification Gates, Workspace-Scoped Security Model, Quality Cost and Latency Release Metrics, RLS Defense in Depth, Environment and Secret Placement, Supabase Workspace Isolation, Continuous Integration Pipeline, Supabase Database Quality Job (+2 more)

### Community 21 - "Provider Routing Strategy"
Cohesion: 0.29
Nodes (7): Thin-Client Cloud Compute Boundary, Provider-Agnostic Capability and Cost Routing, Runtime Topology, Cost and Quality Router Evaluation, Hosted and Burst Cloud Compute Strategy, Fixture-Driven Provider Selection, Intentionally Omitted Local Tools

### Community 22 - "Model Cost Routing"
Cohesion: 0.52
Nodes (4): BenchmarkModel, choose_model(), test_choose_model_prefers_score_per_dollar_above_threshold(), test_choose_model_rejects_missing_capability()

### Community 23 - "Vercel Deployment Config"
Cohesion: 0.29
Nodes (6): buildCommand, devCommand, framework, installCommand, outputDirectory, $schema

### Community 24 - "Contracts TypeScript Config"
Cohesion: 0.33
Nodes (5): compilerOptions, outDir, rootDir, extends, include

### Community 25 - "Evaluation and Fixtures"
Cohesion: 0.40
Nodes (6): Evaluation and Release Gates, Private Fixture Storage Policy, Evaluation Regression Protocol, Representative Evaluation Fixture Corpus, Evaluation Fixtures, Encrypted Private Lecture Fixture Policy

### Community 26 - "Note Schema TS Config"
Cohesion: 0.33
Nodes (5): compilerOptions, outDir, rootDir, extends, include

### Community 27 - "Workflow TS Config"
Cohesion: 0.33
Nodes (5): compilerOptions, outDir, rootDir, extends, include

### Community 28 - "Web Root Layout"
Cohesion: 0.40
Nodes (3): geist, geistMono, metadata

### Community 29 - "Lecture Collection API"
Cohesion: 0.50
Nodes (3): GET(), listLectures(), lectureSummarySchema

### Community 30 - "Transcript API"
Cohesion: 0.67
Nodes (3): getTranscript(), transcriptViewSchema, GET()

## Knowledge Gaps
- **196 isolated node(s):** `stages`, `geist`, `geistMono`, `metadata`, `MainView` (+191 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `SpeechResult` connect `AI Provider Interfaces` to `Lecture Processing Pipeline`, `Evidence Domain Models`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Why does `ProviderRegistry` connect `Lecture Processing Pipeline` to `AI Provider Interfaces`?**
  _High betweenness centrality (0.009) - this node is a cross-community bridge._
- **Are the 17 inferred relationships involving `LecturePipeline` (e.g. with `Argument` and `Connection`) actually correct?**
  _`LecturePipeline` has 17 INFERRED edges - model-reasoned connections that need verification._
- **Are the 17 inferred relationships involving `LectureJob` (e.g. with `Argument` and `Connection`) actually correct?**
  _`LectureJob` has 17 INFERRED edges - model-reasoned connections that need verification._
- **Are the 18 inferred relationships involving `SpeechResult` (e.g. with `ProviderFactory` and `EmbeddingProvider`) actually correct?**
  _`SpeechResult` has 18 INFERRED edges - model-reasoned connections that need verification._
- **Are the 4 inferred relationships involving `StrictModel` (e.g. with `Connection` and `QueuedLecture`) actually correct?**
  _`StrictModel` has 4 INFERRED edges - model-reasoned connections that need verification._
- **What connects `stages`, `geist`, `geistMono` to the rest of the system?**
  _208 weakly-connected nodes found - possible documentation gaps or missing edges._