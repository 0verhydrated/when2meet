-- Sharing exposes only the requested title and date range, never responses or profiles.
begin;
create or replace function public.when2meet_public_preview(meeting_id text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',m.id,'title',m.title,'start_date',m.start_date,'end_date',m.end_date)
 from public.meetings m where m.id=meeting_id and meeting_id ~ '^[a-f0-9]{32}$' and m.deleted_at is null;
$$;
revoke all on function public.when2meet_public_preview(text) from public;
grant execute on function public.when2meet_public_preview(text) to anon, authenticated;
commit;
