-- The private development deployment uses a Postgres-native queue. It is not
-- exposed through PostgREST and is consumed only by the configured worker.

select pgmq.create('lecture_processing');

create or replace function public.enqueue_lecture_processing(message jsonb)
returns bigint
language sql
security definer
set search_path = public, pgmq
as $$
  select pgmq.send(
    queue_name => 'lecture_processing',
    msg => message
  );
$$;

revoke all on function public.enqueue_lecture_processing(jsonb) from public;
grant execute on function public.enqueue_lecture_processing(jsonb) to service_role;
