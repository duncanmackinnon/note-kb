create extension if not exists pgcrypto;
create extension if not exists vector;
create extension if not exists pg_trgm;
create extension if not exists pgmq;

create type public.lecture_status as enum (
  'draft', 'uploading', 'queued', 'processing', 'ready', 'failed', 'deleting'
);
create type public.source_asset_kind as enum (
  'audio', 'video', 'slide_deck', 'board_image', 'screen_capture',
  'student_notes', 'textbook', 'syllabus', 'assignment', 'spreadsheet',
  'dataset', 'code', 'document', 'image'
);
create type public.speaker_role as enum (
  'professor', 'likely_professor', 'student', 'unknown'
);
create type public.turn_kind as enum (
  'professor_speech', 'relevant_question', 'clarification_request',
  'student_answer', 'administrative_exchange', 'side_conversation',
  'noise', 'uncertain'
);
create type public.reconstruction_kind as enum (
  'RECOVERED_AUDIO', 'CORRECTED_ASR', 'SEMANTIC_RECONSTRUCTION', 'UNRECOVERABLE'
);
create type public.concept_kind as enum (
  'concept', 'definition', 'formula', 'theorem', 'procedure', 'person',
  'event', 'dataset', 'code_symbol', 'example', 'misconception',
  'learning_objective'
);
create type public.concept_edge_kind as enum (
  'PREREQUISITE_OF', 'PART_OF', 'EXAMPLE_OF', 'DERIVED_FROM', 'CAUSES',
  'CONTRASTS_WITH', 'EQUIVALENT_TO', 'GENERALIZES', 'APPLIES_TO',
  'CORRECTS_MISCONCEPTION', 'MENTIONED_IN', 'ASSESSED_BY'
);
create type public.evidence_type as enum (
  'transcript', 'audio', 'video', 'slide', 'document', 'spreadsheet',
  'image', 'note'
);
create type public.study_event_kind as enum (
  'viewed', 'answered', 'hint_used', 'clip_played', 'flashcard_reviewed',
  'bookmark_created', 'note_edited'
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  code text,
  term text,
  description text,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index courses_workspace_idx on public.courses(workspace_id);

create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  occurred_at timestamptz,
  duration_ms bigint check (duration_ms is null or duration_ms > 0),
  status public.lecture_status not null default 'draft',
  processing_progress real not null default 0 check (processing_progress between 0 and 1),
  professor_speaker_id uuid,
  professor_confidence real check (professor_confidence between 0 and 1),
  topic_labels text[] not null default '{}',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lectures_course_occurred_idx on public.lectures(course_id, occurred_at desc);
create index lectures_workspace_status_idx on public.lectures(workspace_id, status);

create table public.source_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  kind public.source_asset_kind not null,
  file_name text not null,
  mime_type text not null,
  storage_bucket text not null,
  storage_path text not null,
  byte_size bigint not null check (byte_size >= 0),
  sha256 text not null,
  media_metadata jsonb not null default '{}'::jsonb,
  retention_expires_at timestamptz,
  deletion_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, sha256, storage_path)
);
create index source_assets_lecture_idx on public.source_assets(lecture_id);
create index source_assets_retention_idx
  on public.source_assets(retention_expires_at)
  where deletion_confirmed_at is null;

create table public.processing_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  workflow_version text not null,
  status text not null check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  current_stage text,
  idempotency_key text not null unique,
  started_at timestamptz,
  completed_at timestamptz,
  error jsonb,
  created_at timestamptz not null default now()
);
create index processing_runs_lecture_idx on public.processing_runs(lecture_id, created_at desc);

create table public.processing_stage_attempts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  processing_run_id uuid not null references public.processing_runs(id) on delete cascade,
  stage text not null,
  attempt integer not null check (attempt > 0),
  status text not null check (status in ('running', 'completed', 'skipped', 'failed')),
  artifact_ids uuid[] not null default '{}',
  metrics jsonb not null default '{}'::jsonb,
  error jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (processing_run_id, stage, attempt)
);

create table public.speakers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  label text not null,
  role public.speaker_role not null default 'unknown',
  role_score real check (role_score between 0 and 1),
  role_features jsonb not null default '{}'::jsonb,
  external_cluster_key text,
  created_at timestamptz not null default now()
);
alter table public.lectures
  add constraint lectures_professor_speaker_fk
  foreign key (professor_speaker_id) references public.speakers(id) on delete set null;
create index speakers_lecture_idx on public.speakers(lecture_id);

create table public.speaker_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  canonical_label text not null,
  vocabulary jsonb not null default '[]'::jsonb,
  verbal_patterns jsonb not null default '[]'::jsonb,
  pronunciation_map jsonb not null default '{}'::jsonb,
  recurring_analogies jsonb not null default '[]'::jsonb,
  teaching_style jsonb not null default '{}'::jsonb,
  pace_words_per_minute real,
  encrypted_voice_embedding bytea,
  voice_embedding_key_id text,
  updated_from_lecture_id uuid references public.lectures(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, canonical_label)
);

create table public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  speaker_id uuid references public.speakers(id) on delete set null,
  sequence integer not null check (sequence >= 0),
  start_ms bigint not null check (start_ms >= 0),
  end_ms bigint not null check (end_ms > start_ms),
  evidence_text text not null,
  corrected_text text not null,
  focused_text text,
  turn_kind public.turn_kind not null default 'uncertain',
  confidence real not null check (confidence between 0 and 1),
  speaker_confidence real not null check (speaker_confidence between 0 and 1),
  overlapped boolean not null default false,
  collapsed_in_focused_view boolean not null default false,
  words jsonb not null default '[]'::jsonb,
  provider_metadata jsonb not null default '{}'::jsonb,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(corrected_text, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(evidence_text, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  unique (lecture_id, sequence)
);
create index transcript_segments_lecture_time_idx
  on public.transcript_segments(lecture_id, start_ms);
create index transcript_segments_search_idx
  on public.transcript_segments using gin(search_vector);

create table public.transcript_revisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  segment_id uuid not null references public.transcript_segments(id) on delete cascade,
  original_text text not null,
  revised_text text not null,
  reason text not null check (
    reason in ('punctuation', 'terminology', 'speaker_context', 'asr_alternative', 'recovered_audio')
  ),
  confidence real not null check (confidence between 0 and 1),
  processing_run_id uuid references public.processing_runs(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.overlap_regions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  segment_id uuid references public.transcript_segments(id) on delete set null,
  start_ms bigint not null check (start_ms >= 0),
  end_ms bigint not null check (end_ms > start_ms),
  overlap_confidence real not null check (overlap_confidence between 0 and 1),
  separation_artifact_ids uuid[] not null default '{}',
  status text not null check (status in ('detected', 'separating', 'adjudicating', 'resolved', 'unrecoverable')),
  created_at timestamptz not null default now()
);

create table public.reconstructions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  segment_id uuid references public.transcript_segments(id) on delete set null,
  overlap_region_id uuid references public.overlap_regions(id) on delete set null,
  kind public.reconstruction_kind not null,
  start_ms bigint not null,
  end_ms bigint not null,
  best_interpretation text,
  interpretation_level text not null check (interpretation_level in ('wording', 'meaning', 'unknown')),
  alternatives jsonb not null default '[]'::jsonb,
  confidence real not null check (confidence between 0 and 1),
  adjudication jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.visual_frames (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  source_asset_id uuid not null references public.source_assets(id) on delete cascade,
  start_ms bigint,
  end_ms bigint,
  page_or_slide integer,
  storage_path text,
  ocr_text text,
  visual_kind text not null check (
    visual_kind in ('slide', 'whiteboard', 'screen', 'equation', 'code', 'table', 'chart', 'diagram', 'figure')
  ),
  extracted_objects jsonb not null default '[]'::jsonb,
  perceptual_hash text,
  created_at timestamptz not null default now()
);
create index visual_frames_lecture_time_idx on public.visual_frames(lecture_id, start_ms);

create table public.lecture_timeline_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  kind text not null check (
    kind in ('transcript', 'slide_change', 'board_change', 'equation', 'code', 'figure', 'audio_clip', 'bookmark')
  ),
  start_ms bigint not null check (start_ms >= 0),
  end_ms bigint,
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index timeline_events_lecture_time_idx
  on public.lecture_timeline_events(lecture_id, start_ms);

create table public.source_chunks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  source_asset_id uuid references public.source_assets(id) on delete cascade,
  transcript_segment_id uuid references public.transcript_segments(id) on delete cascade,
  chunk_kind text not null,
  content text not null,
  source_locator jsonb not null default '{}'::jsonb,
  speaker_id uuid references public.speakers(id) on delete set null,
  confidence real check (confidence between 0 and 1),
  search_vector tsvector generated always as (to_tsvector('english', content)) stored,
  created_at timestamptz not null default now(),
  check (
    source_asset_id is not null or
    transcript_segment_id is not null or
    lecture_id is not null
  )
);
create index source_chunks_course_idx on public.source_chunks(course_id);
create index source_chunks_search_idx on public.source_chunks using gin(search_vector);

create table public.concepts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  canonical_label text not null,
  kind public.concept_kind not null,
  description text not null,
  aliases text[] not null default '{}',
  first_introduced_lecture_id uuid references public.lectures(id) on delete set null,
  first_introduced_ms bigint,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, canonical_label, kind)
);
create index concepts_course_idx on public.concepts(course_id);
create index concepts_label_trgm_idx on public.concepts using gin(canonical_label gin_trgm_ops);

create table public.concept_edges (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  source_concept_id uuid not null references public.concepts(id) on delete cascade,
  target_concept_id uuid not null references public.concepts(id) on delete cascade,
  kind public.concept_edge_kind not null,
  confidence real not null check (confidence between 0 and 1),
  created_at timestamptz not null default now(),
  unique (source_concept_id, target_concept_id, kind),
  check (source_concept_id <> target_concept_id)
);
create index concept_edges_source_idx on public.concept_edges(source_concept_id);
create index concept_edges_target_idx on public.concept_edges(target_concept_id);

create table public.concept_mentions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  concept_id uuid not null references public.concepts(id) on delete cascade,
  source_chunk_id uuid references public.source_chunks(id) on delete cascade,
  transcript_segment_id uuid references public.transcript_segments(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  mention_kind text not null check (
    mention_kind in ('introduced', 'defined', 'explained', 'extended', 'corrected', 'applied', 'assessed', 'referenced')
  ),
  salience real not null check (salience between 0 and 1),
  created_at timestamptz not null default now(),
  check (source_chunk_id is not null or transcript_segment_id is not null)
);

create table public.note_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  title text not null,
  theme text not null check (theme in ('academic', 'revision', 'handwritten', 'presentation', 'accessible')),
  schema_version text not null,
  document jsonb not null,
  version integer not null check (version > 0),
  status text not null check (status in ('draft', 'published', 'superseded')),
  created_at timestamptz not null default now(),
  unique (lecture_id, version)
);

create table public.note_blocks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  note_document_id uuid not null references public.note_documents(id) on delete cascade,
  sequence integer not null check (sequence >= 0),
  block_type text not null,
  content jsonb not null,
  created_at timestamptz not null default now(),
  unique (note_document_id, sequence)
);

create table public.audio_clips (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  title text not null,
  start_ms bigint not null,
  end_ms bigint not null,
  speaker_id uuid references public.speakers(id) on delete set null,
  transcript text not null,
  temporary_storage_path text,
  local_object_key text,
  checksum text not null,
  localization_acknowledged_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_ms > start_ms)
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  kind text not null check (
    kind in ('recall', 'explanation', 'application', 'transfer', 'error_diagnosis',
             'worked_completion', 'exam_style', 'connection')
  ),
  difficulty integer not null check (difficulty between 1 and 5),
  prompt text not null,
  hints jsonb not null default '[]'::jsonb,
  answer text not null,
  validation jsonb not null,
  created_at timestamptz not null default now()
);

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete cascade,
  concept_id uuid references public.concepts(id) on delete cascade,
  kind text not null check (
    kind in ('atomic', 'explanation', 'formula', 'diagram', 'audio', 'error_correction')
  ),
  front jsonb not null,
  back jsonb not null,
  created_at timestamptz not null default now()
);

create table public.student_mastery (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  concept_id uuid not null references public.concepts(id) on delete cascade,
  mastery real not null default 0 check (mastery between 0 and 1),
  confidence real not null default 0 check (confidence between 0 and 1),
  last_reviewed_at timestamptz,
  due_at timestamptz,
  common_errors jsonb not null default '[]'::jsonb,
  preference_profile jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, concept_id)
);

create table public.study_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete set null,
  concept_id uuid references public.concepts(id) on delete set null,
  exercise_id uuid references public.exercises(id) on delete set null,
  flashcard_id uuid references public.flashcards(id) on delete set null,
  kind public.study_event_kind not null,
  result jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index study_events_user_time_idx on public.study_events(user_id, occurred_at desc);

create table public.citations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_type public.evidence_type not null,
  source_asset_id uuid references public.source_assets(id) on delete cascade,
  transcript_segment_id uuid references public.transcript_segments(id) on delete cascade,
  reconstruction_id uuid references public.reconstructions(id) on delete cascade,
  source_chunk_id uuid references public.source_chunks(id) on delete cascade,
  note_block_id uuid references public.note_blocks(id) on delete cascade,
  concept_edge_id uuid references public.concept_edges(id) on delete cascade,
  exercise_id uuid references public.exercises(id) on delete cascade,
  label text not null,
  locator jsonb not null default '{}'::jsonb,
  quote text,
  created_at timestamptz not null default now()
);

create table public.embeddings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_chunk_id uuid references public.source_chunks(id) on delete cascade,
  concept_id uuid references public.concepts(id) on delete cascade,
  model text not null,
  dimensions integer not null,
  embedding vector(1536) not null,
  created_at timestamptz not null default now(),
  check (source_chunk_id is not null or concept_id is not null)
);
create index embeddings_cosine_idx
  on public.embeddings using hnsw (embedding vector_cosine_ops);

create table public.model_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  processing_run_id uuid references public.processing_runs(id) on delete set null,
  lecture_id uuid references public.lectures(id) on delete set null,
  task text not null,
  provider text not null,
  model text not null,
  input_units numeric not null default 0,
  cached_input_units numeric not null default 0,
  output_units numeric not null default 0,
  audio_seconds numeric not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  latency_ms integer,
  benchmark_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index model_usage_workspace_time_idx on public.model_usage(workspace_id, created_at desc);

create table public.artifact_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  artifact_type text not null,
  artifact_id uuid not null,
  version integer not null check (version > 0),
  source_hashes text[] not null default '{}',
  processing_run_id uuid references public.processing_runs(id) on delete set null,
  provider_versions jsonb not null default '{}'::jsonb,
  prompt_versions jsonb not null default '{}'::jsonb,
  validation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (artifact_type, artifact_id, version)
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger workspaces_set_updated_at before update on public.workspaces
for each row execute function public.set_updated_at();
create trigger courses_set_updated_at before update on public.courses
for each row execute function public.set_updated_at();
create trigger lectures_set_updated_at before update on public.lectures
for each row execute function public.set_updated_at();
create trigger speaker_profiles_set_updated_at before update on public.speaker_profiles
for each row execute function public.set_updated_at();
create trigger concepts_set_updated_at before update on public.concepts
for each row execute function public.set_updated_at();
create trigger mastery_set_updated_at before update on public.student_mastery
for each row execute function public.set_updated_at();

create or replace function public.has_workspace_access(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_admin(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

grant execute on function public.has_workspace_access(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'workspaces', 'workspace_members', 'courses', 'lectures', 'source_assets',
    'processing_runs', 'processing_stage_attempts', 'speakers', 'speaker_profiles',
    'transcript_segments', 'transcript_revisions', 'overlap_regions',
    'reconstructions', 'visual_frames', 'lecture_timeline_events', 'source_chunks',
    'concepts', 'concept_edges', 'concept_mentions', 'note_documents', 'note_blocks',
    'audio_clips', 'exercises', 'flashcards', 'student_mastery', 'study_events',
    'citations', 'embeddings', 'model_usage', 'artifact_versions'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end $$;

create policy workspaces_select on public.workspaces
for select using (public.has_workspace_access(id));
create policy workspaces_update on public.workspaces
for update using (public.is_workspace_admin(id));

create policy workspace_members_select on public.workspace_members
for select using (public.has_workspace_access(workspace_id));
create policy workspace_members_admin_all on public.workspace_members
for all using (public.is_workspace_admin(workspace_id))
with check (public.is_workspace_admin(workspace_id));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'courses', 'lectures', 'source_assets', 'processing_runs',
    'processing_stage_attempts', 'speakers', 'speaker_profiles',
    'transcript_segments', 'transcript_revisions', 'overlap_regions',
    'reconstructions', 'visual_frames', 'lecture_timeline_events', 'source_chunks',
    'concepts', 'concept_edges', 'concept_mentions', 'note_documents', 'note_blocks',
    'audio_clips', 'exercises', 'flashcards', 'student_mastery', 'study_events',
    'citations', 'embeddings', 'model_usage', 'artifact_versions'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select using (public.has_workspace_access(workspace_id))',
      table_name || '_select', table_name
    );
    execute format(
      'create policy %I on public.%I for insert with check (public.has_workspace_access(workspace_id))',
      table_name || '_insert', table_name
    );
    execute format(
      'create policy %I on public.%I for update using (public.has_workspace_access(workspace_id)) with check (public.has_workspace_access(workspace_id))',
      table_name || '_update', table_name
    );
    execute format(
      'create policy %I on public.%I for delete using (public.has_workspace_access(workspace_id))',
      table_name || '_delete', table_name
    );
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('raw-audio-temp', 'raw-audio-temp', false, 10737418240),
  ('derived-audio-temp', 'derived-audio-temp', false, 1073741824),
  ('course-materials', 'course-materials', false, 2147483648),
  ('exports', 'exports', false, 2147483648)
on conflict (id) do nothing;

create policy storage_workspace_select on storage.objects
for select using (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);

create policy storage_workspace_insert on storage.objects
for insert with check (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);

create policy storage_workspace_update on storage.objects
for update using (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);

create policy storage_workspace_delete on storage.objects
for delete using (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and public.has_workspace_access(((storage.foldername(name))[1])::uuid)
);

create or replace function public.hybrid_search_chunks(
  target_workspace_id uuid,
  target_course_id uuid,
  query_text text,
  query_embedding vector(1536),
  match_count integer default 20
)
returns table (
  chunk_id uuid,
  content text,
  lexical_rank real,
  semantic_rank real
)
language sql
stable
security invoker
as $$
  with lexical as (
    select
      sc.id,
      row_number() over (
        order by ts_rank_cd(sc.search_vector, websearch_to_tsquery('english', query_text)) desc
      )::real as rank
    from public.source_chunks sc
    where sc.workspace_id = target_workspace_id
      and sc.course_id = target_course_id
      and sc.search_vector @@ websearch_to_tsquery('english', query_text)
    limit match_count * 3
  ),
  semantic as (
    select
      sc.id,
      row_number() over (order by e.embedding <=> query_embedding)::real as rank
    from public.source_chunks sc
    join public.embeddings e on e.source_chunk_id = sc.id
    where sc.workspace_id = target_workspace_id
      and sc.course_id = target_course_id
    limit match_count * 3
  )
  select
    sc.id,
    sc.content,
    coalesce(l.rank, 100000)::real,
    coalesce(s.rank, 100000)::real
  from public.source_chunks sc
  left join lexical l on l.id = sc.id
  left join semantic s on s.id = sc.id
  where sc.workspace_id = target_workspace_id
    and sc.course_id = target_course_id
    and (l.id is not null or s.id is not null)
  order by (
    1.0 / (60 + coalesce(l.rank, 100000)) +
    1.0 / (60 + coalesce(s.rank, 100000))
  ) desc
  limit match_count;
$$;
