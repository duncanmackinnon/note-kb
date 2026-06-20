create or replace function public.assets_due_for_deletion(batch_size integer default 100)
returns setof public.source_assets
language sql
stable
security definer
set search_path = public
as $$
  select *
  from public.source_assets
  where retention_expires_at is not null
    and retention_expires_at <= now()
    and deletion_confirmed_at is null
  order by retention_expires_at
  limit batch_size;
$$;

create or replace function public.acknowledge_asset_deletion(asset_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.source_assets
  set deletion_confirmed_at = now()
  where id = asset_id;
$$;

revoke all on function public.assets_due_for_deletion(integer) from public;
revoke all on function public.acknowledge_asset_deletion(uuid) from public;
grant execute on function public.assets_due_for_deletion(integer) to service_role;
grant execute on function public.acknowledge_asset_deletion(uuid) to service_role;
