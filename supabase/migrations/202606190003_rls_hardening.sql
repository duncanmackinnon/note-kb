-- RLS is the tenant boundary for browser and mobile clients. This migration
-- separates user-writable records from worker-owned artifacts, provides a safe
-- workspace bootstrap RPC, and prevents cross-workspace foreign references.

create or replace function public.is_workspace_owner(target_workspace_id uuid)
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
      and role = 'owner'
  );
$$;

create or replace function public.create_workspace(workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created_workspace_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  if nullif(btrim(workspace_name), '') is null then
    raise exception 'Workspace name is required' using errcode = '22023';
  end if;

  insert into public.workspaces (name)
  values (btrim(workspace_name))
  returning id into created_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (created_workspace_id, current_user_id, 'owner');

  return created_workspace_id;
end;
$$;

revoke all on function public.has_workspace_access(uuid) from public;
revoke all on function public.is_workspace_admin(uuid) from public;
revoke all on function public.is_workspace_owner(uuid) from public;
revoke all on function public.create_workspace(text) from public;

grant execute on function public.has_workspace_access(uuid) to authenticated, service_role;
grant execute on function public.is_workspace_admin(uuid) to authenticated, service_role;
grant execute on function public.is_workspace_owner(uuid) to authenticated, service_role;
grant execute on function public.create_workspace(text) to authenticated;

drop policy if exists workspaces_select on public.workspaces;
drop policy if exists workspaces_update on public.workspaces;
drop policy if exists workspaces_delete on public.workspaces;
drop policy if exists workspace_members_select on public.workspace_members;
drop policy if exists workspace_members_admin_all on public.workspace_members;

create policy workspaces_select on public.workspaces
for select to authenticated
using ((select public.has_workspace_access(id)));

create policy workspaces_update on public.workspaces
for update to authenticated
using ((select public.is_workspace_admin(id)))
with check ((select public.is_workspace_admin(id)));

create policy workspaces_delete on public.workspaces
for delete to authenticated
using ((select public.is_workspace_owner(id)));

create policy workspace_members_select on public.workspace_members
for select to authenticated
using ((select public.has_workspace_access(workspace_id)));

create policy workspace_members_admin_all on public.workspace_members
for all to authenticated
using ((select public.is_workspace_admin(workspace_id)))
with check ((select public.is_workspace_admin(workspace_id)));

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
    execute format('drop policy if exists %I on public.%I', table_name || '_select', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_insert', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_update', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_delete', table_name);
    execute format('revoke all on table public.%I from anon, authenticated', table_name);
  end loop;
end $$;

revoke all on table public.workspaces, public.workspace_members from anon, authenticated;
grant select, update, delete on table public.workspaces to authenticated;
grant select, insert, update, delete on table public.workspace_members to authenticated;

-- Records explicitly authored by a workspace member.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['courses', 'lectures', 'source_assets']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.has_workspace_access(workspace_id)))',
      table_name || '_member_select', table_name
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select public.has_workspace_access(workspace_id)))',
      table_name || '_member_insert', table_name
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select public.has_workspace_access(workspace_id))) with check ((select public.has_workspace_access(workspace_id)))',
      table_name || '_member_update', table_name
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select public.has_workspace_access(workspace_id)))',
      table_name || '_member_delete', table_name
    );
    execute format(
      'grant select, insert, update, delete on table public.%I to authenticated',
      table_name
    );
  end loop;
end $$;

-- Generated course artifacts are readable by members but writable only by the
-- service-role cloud workers.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'processing_runs', 'processing_stage_attempts', 'speakers', 'speaker_profiles',
    'transcript_segments', 'transcript_revisions', 'overlap_regions',
    'reconstructions', 'visual_frames', 'lecture_timeline_events', 'source_chunks',
    'concepts', 'concept_edges', 'concept_mentions', 'note_documents', 'note_blocks',
    'audio_clips', 'exercises', 'flashcards', 'citations'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.has_workspace_access(workspace_id)))',
      table_name || '_member_select', table_name
    );
    execute format('grant select on table public.%I to authenticated', table_name);
  end loop;
end $$;

-- Mastery is a private overlay. Workspace peers cannot read or modify another
-- student's mastery or study event stream.
create policy student_mastery_own_all on public.student_mastery
for all to authenticated
using (
  user_id = (select auth.uid())
  and (select public.has_workspace_access(workspace_id))
)
with check (
  user_id = (select auth.uid())
  and (select public.has_workspace_access(workspace_id))
);

create policy study_events_own_all on public.study_events
for all to authenticated
using (
  user_id = (select auth.uid())
  and (select public.has_workspace_access(workspace_id))
)
with check (
  user_id = (select auth.uid())
  and (select public.has_workspace_access(workspace_id))
);

grant select, insert, update, delete on table public.student_mastery to authenticated;
grant select, insert, update, delete on table public.study_events to authenticated;

-- Embeddings, model cost records, and generic artifact internals are server-only.
revoke all on table public.embeddings, public.model_usage, public.artifact_versions
from anon, authenticated;

create or replace function public.enforce_same_workspace()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  argument_index integer := 0;
  reference_column text;
  reference_table text;
  reference_value text;
  reference_workspace_id uuid;
begin
  while argument_index < tg_nargs loop
    reference_column := tg_argv[argument_index];
    reference_table := tg_argv[argument_index + 1];
    reference_value := to_jsonb(new) ->> reference_column;

    if reference_value is not null then
      execute format(
        'select workspace_id from public.%I where id = $1',
        reference_table
      )
      into reference_workspace_id
      using reference_value::uuid;

      if reference_workspace_id is null then
        raise foreign_key_violation using
          message = format('%s does not reference an existing %s row', reference_column, reference_table);
      end if;
      if reference_workspace_id <> new.workspace_id then
        raise check_violation using
          message = format('%s must belong to the same workspace', reference_column);
      end if;
    end if;

    argument_index := argument_index + 2;
  end loop;
  return new;
end;
$$;

revoke all on function public.enforce_same_workspace() from public;

create trigger lectures_workspace_guard before insert or update on public.lectures
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'professor_speaker_id', 'speakers');
create trigger source_assets_workspace_guard before insert or update on public.source_assets
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'lecture_id', 'lectures');
create trigger processing_runs_workspace_guard before insert or update on public.processing_runs
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures');
create trigger processing_stage_attempts_workspace_guard before insert or update on public.processing_stage_attempts
for each row execute function public.enforce_same_workspace('processing_run_id', 'processing_runs');
create trigger speakers_workspace_guard before insert or update on public.speakers
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'lecture_id', 'lectures');
create trigger speaker_profiles_workspace_guard before insert or update on public.speaker_profiles
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'updated_from_lecture_id', 'lectures');
create trigger transcript_segments_workspace_guard before insert or update on public.transcript_segments
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures', 'speaker_id', 'speakers');
create trigger transcript_revisions_workspace_guard before insert or update on public.transcript_revisions
for each row execute function public.enforce_same_workspace('segment_id', 'transcript_segments', 'processing_run_id', 'processing_runs');
create trigger overlap_regions_workspace_guard before insert or update on public.overlap_regions
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures', 'segment_id', 'transcript_segments');
create trigger reconstructions_workspace_guard before insert or update on public.reconstructions
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures', 'segment_id', 'transcript_segments', 'overlap_region_id', 'overlap_regions');
create trigger visual_frames_workspace_guard before insert or update on public.visual_frames
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures', 'source_asset_id', 'source_assets');
create trigger lecture_timeline_events_workspace_guard before insert or update on public.lecture_timeline_events
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures');
create trigger source_chunks_workspace_guard before insert or update on public.source_chunks
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'lecture_id', 'lectures', 'source_asset_id', 'source_assets', 'transcript_segment_id', 'transcript_segments', 'speaker_id', 'speakers');
create trigger concepts_workspace_guard before insert or update on public.concepts
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'first_introduced_lecture_id', 'lectures');
create trigger concept_edges_workspace_guard before insert or update on public.concept_edges
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'source_concept_id', 'concepts', 'target_concept_id', 'concepts');
create trigger concept_mentions_workspace_guard before insert or update on public.concept_mentions
for each row execute function public.enforce_same_workspace('concept_id', 'concepts', 'source_chunk_id', 'source_chunks', 'transcript_segment_id', 'transcript_segments', 'lecture_id', 'lectures');
create trigger note_documents_workspace_guard before insert or update on public.note_documents
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures');
create trigger note_blocks_workspace_guard before insert or update on public.note_blocks
for each row execute function public.enforce_same_workspace('note_document_id', 'note_documents');
create trigger audio_clips_workspace_guard before insert or update on public.audio_clips
for each row execute function public.enforce_same_workspace('lecture_id', 'lectures', 'speaker_id', 'speakers');
create trigger exercises_workspace_guard before insert or update on public.exercises
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'lecture_id', 'lectures');
create trigger flashcards_workspace_guard before insert or update on public.flashcards
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'lecture_id', 'lectures', 'concept_id', 'concepts');
create trigger student_mastery_workspace_guard before insert or update on public.student_mastery
for each row execute function public.enforce_same_workspace('concept_id', 'concepts');
create trigger study_events_workspace_guard before insert or update on public.study_events
for each row execute function public.enforce_same_workspace('course_id', 'courses', 'lecture_id', 'lectures', 'concept_id', 'concepts', 'exercise_id', 'exercises', 'flashcard_id', 'flashcards');
create trigger citations_workspace_guard before insert or update on public.citations
for each row execute function public.enforce_same_workspace('source_asset_id', 'source_assets', 'transcript_segment_id', 'transcript_segments', 'reconstruction_id', 'reconstructions', 'source_chunk_id', 'source_chunks', 'note_block_id', 'note_blocks', 'concept_edge_id', 'concept_edges', 'exercise_id', 'exercises');
create trigger embeddings_workspace_guard before insert or update on public.embeddings
for each row execute function public.enforce_same_workspace('source_chunk_id', 'source_chunks', 'concept_id', 'concepts');
create trigger model_usage_workspace_guard before insert or update on public.model_usage
for each row execute function public.enforce_same_workspace('processing_run_id', 'processing_runs', 'lecture_id', 'lectures');
create trigger artifact_versions_workspace_guard before insert or update on public.artifact_versions
for each row execute function public.enforce_same_workspace('processing_run_id', 'processing_runs');

create or replace function public.storage_object_workspace_id(object_name text)
returns uuid
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when split_part(object_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      then split_part(object_name, '/', 1)::uuid
    else null
  end;
$$;

revoke all on function public.storage_object_workspace_id(text) from public;
grant execute on function public.storage_object_workspace_id(text) to authenticated, service_role;

drop policy if exists storage_workspace_select on storage.objects;
drop policy if exists storage_workspace_insert on storage.objects;
drop policy if exists storage_workspace_update on storage.objects;
drop policy if exists storage_workspace_delete on storage.objects;

create policy storage_workspace_select on storage.objects
for select to authenticated using (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and (select public.has_workspace_access(public.storage_object_workspace_id(name)))
);
create policy storage_workspace_insert on storage.objects
for insert to authenticated with check (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and (select public.has_workspace_access(public.storage_object_workspace_id(name)))
);
create policy storage_workspace_update on storage.objects
for update to authenticated using (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and (select public.has_workspace_access(public.storage_object_workspace_id(name)))
)
with check (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and (select public.has_workspace_access(public.storage_object_workspace_id(name)))
);
create policy storage_workspace_delete on storage.objects
for delete to authenticated using (
  bucket_id in ('raw-audio-temp', 'derived-audio-temp', 'course-materials', 'exports')
  and (select public.has_workspace_access(public.storage_object_workspace_id(name)))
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
security definer
set search_path = public
as $$
  with allowed as (
    select 1
    where auth.role() = 'service_role'
       or public.has_workspace_access(target_workspace_id)
  ),
  lexical as (
    select
      sc.id,
      row_number() over (
        order by ts_rank_cd(sc.search_vector, websearch_to_tsquery('english', query_text)) desc
      )::real as rank
    from public.source_chunks sc, allowed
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
    cross join allowed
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
  cross join allowed
  where sc.workspace_id = target_workspace_id
    and sc.course_id = target_course_id
    and (l.id is not null or s.id is not null)
  order by (
    1.0 / (60 + coalesce(l.rank, 100000)) +
    1.0 / (60 + coalesce(s.rank, 100000))
  ) desc
  limit match_count;
$$;

revoke all on function public.hybrid_search_chunks(uuid, uuid, text, vector, integer)
from public;
grant execute on function public.hybrid_search_chunks(uuid, uuid, text, vector, integer)
to authenticated, service_role;
