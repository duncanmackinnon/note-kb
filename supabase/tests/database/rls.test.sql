begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

insert into auth.users (
  id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  (
    '10000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'owner-a@example.test',
    '',
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'owner-b@example.test',
    '',
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  );

insert into public.workspaces (id, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Workspace A'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Workspace B');

insert into public.workspace_members (workspace_id, user_id, role)
values
  (
    'aaaaaaaa-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'owner'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'owner'
  );

insert into public.courses (id, workspace_id, title)
values
  (
    'aaaaaaaa-1000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'Course A'
  ),
  (
    'bbbbbbbb-1000-4000-8000-000000000002',
    'bbbbbbbb-0000-4000-8000-000000000002',
    'Course B'
  );

insert into public.concepts (id, workspace_id, course_id, canonical_label, kind, description)
values
  (
    'aaaaaaaa-2000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'aaaaaaaa-1000-4000-8000-000000000001',
    'Concept A',
    'concept',
    'Owned by workspace A'
  ),
  (
    'bbbbbbbb-2000-4000-8000-000000000002',
    'bbbbbbbb-0000-4000-8000-000000000002',
    'bbbbbbbb-1000-4000-8000-000000000002',
    'Concept B',
    'concept',
    'Owned by workspace B'
  );

insert into public.student_mastery (workspace_id, user_id, concept_id, mastery, confidence)
values
  (
    'aaaaaaaa-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'aaaaaaaa-2000-4000-8000-000000000001',
    0.5,
    0.5
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'bbbbbbbb-2000-4000-8000-000000000002',
    0.7,
    0.6
  );

select ok(
  (select relrowsecurity from pg_class where oid = 'public.courses'::regclass),
  'RLS is enabled on courses'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.student_mastery'::regclass),
  'RLS is enabled on student mastery'
);
select throws_ok(
  $$
    insert into public.lectures (workspace_id, course_id, title)
    values (
      'aaaaaaaa-0000-4000-8000-000000000001',
      'bbbbbbbb-1000-4000-8000-000000000002',
      'Invalid cross-workspace lecture'
    )
  $$,
  '23514',
  'course_id must belong to the same workspace',
  'Cross-workspace references are rejected'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select results_eq(
  $$ select name from public.workspaces order by name $$,
  $$ values ('Workspace A'::text) $$,
  'A user sees only their workspace'
);
select results_eq(
  $$ select title from public.courses order by title $$,
  $$ values ('Course A'::text) $$,
  'A user sees only courses in their workspace'
);
select lives_ok(
  $$
    insert into public.courses (workspace_id, title)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'Member-created course')
  $$,
  'A member can create records in their workspace'
);
select throws_ok(
  $$
    insert into public.courses (workspace_id, title)
    values ('bbbbbbbb-0000-4000-8000-000000000002', 'Forbidden course')
  $$,
  '42501',
  'new row violates row-level security policy for table "courses"',
  'A member cannot write to another workspace'
);
select throws_ok(
  $$
    insert into public.processing_runs (
      workspace_id, lecture_id, workflow_version, status, idempotency_key
    )
    values (
      'aaaaaaaa-0000-4000-8000-000000000001',
      'aaaaaaaa-3000-4000-8000-000000000001',
      'test',
      'queued',
      'forbidden-client-write'
    )
  $$,
  '42501',
  'permission denied for table processing_runs',
  'Authenticated clients cannot write worker-owned processing records'
);
select is(
  (select count(*)::bigint from public.student_mastery),
  1::bigint,
  'A student sees only their own mastery overlay'
);
select lives_ok(
  $$ select public.create_workspace('Bootstrap workspace') $$,
  'An authenticated user can bootstrap a workspace through the RPC'
);
select is(
  (
    select count(*)::bigint
    from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id
    where wm.user_id = '10000000-0000-4000-8000-000000000001'
      and wm.role = 'owner'
      and w.name = 'Bootstrap workspace'
  ),
  1::bigint,
  'Workspace bootstrap creates the owner membership atomically'
);

reset role;
select * from finish();
rollback;
