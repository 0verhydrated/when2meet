-- A dedicated build-only key exports share metadata, never participant data.
begin;
create table if not exists public.preview_export_config (
 id boolean primary key default true check(id),
 token_hash text not null check(length(token_hash)=64)
);
alter table public.preview_export_config enable row level security;
revoke all on public.preview_export_config from public,anon,authenticated;
create or replace function public.when2meet_preview_export(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when length(p_token)=64 and exists (
  select 1 from public.preview_export_config where token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
 ) then (
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'start_date',m.start_date,'end_date',m.end_date) order by m.id),'[]'::jsonb)
  from public.meetings m where m.deleted_at is null
 ) else null end;
$$;
revoke all on function public.when2meet_preview_export(text) from public;
grant execute on function public.when2meet_preview_export(text) to anon,authenticated;
commit;
