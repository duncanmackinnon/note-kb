-- Add stylus ink support to evidence_type and persist multi-page ink notebooks per lecture.

alter type public.evidence_type add value if not exists 'ink';

alter table public.lecture_timeline_events
  drop constraint if exists lecture_timeline_events_kind_check;

alter table public.lecture_timeline_events
  add constraint lecture_timeline_events_kind_check check (
    kind in (
      'transcript',
      'slide_change',
      'board_change',
      'equation',
      'code',
      'figure',
      'audio_clip',
      'bookmark',
      'ink_note'
    )
  );

create table if not exists public.ink_pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  page_number integer not null default 1 check (page_number > 0),
  paper_template text not null default 'ruled' check (
    paper_template in ('ruled', 'grid', 'cornell', 'blank')
  ),
  strokes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lecture_id, page_number)
);

create index if not exists ink_pages_lecture_idx on public.ink_pages(lecture_id, page_number);

create trigger ink_pages_set_updated_at before update on public.ink_pages
for each row execute function public.set_updated_at();

alter table public.ink_pages enable row level security;

create policy ink_pages_select on public.ink_pages
for select using (public.has_workspace_access(workspace_id));

create policy ink_pages_insert on public.ink_pages
for insert with check (public.has_workspace_access(workspace_id));

create policy ink_pages_update on public.ink_pages
for update using (public.has_workspace_access(workspace_id))
with check (public.has_workspace_access(workspace_id));

create policy ink_pages_delete on public.ink_pages
for delete using (public.has_workspace_access(workspace_id));
