-- Compute weekly exclusions once per response, then reuse them for every cell.
begin;
create or replace function public.when2meet_effective_slots(p_slots jsonb,p_fixed jsonb,p_overrides jsonb) returns jsonb
language sql immutable set search_path='' as $$
 with eligible as materialized (
   select public.when2meet_effective_slots(p_slots,p_fixed) slots
 )
 select coalesce(jsonb_agg(s order by ord),'[]'::jsonb)
 from jsonb_array_elements(p_slots) with ordinality as t(s,ord) cross join eligible
 where p_overrides ? (s #>> '{}') or eligible.slots ? (s #>> '{}');
$$;
revoke all on function public.when2meet_effective_slots(jsonb,jsonb,jsonb) from public, anon, authenticated;
-- Keep the existing authorization, validation, and write paths unchanged.
do $$
declare definition text;
begin
 select pg_get_functiondef('public.when2meet_api_base(text,text,jsonb)'::regprocedure) into definition;
 if position('with availability as (' in definition) > 0 then
   execute replace(definition,'with availability as (','with availability as materialized (');
 elsif position('with availability as materialized (' in definition) = 0 then
   raise exception 'Expected meeting aggregation not found';
 end if;
end;
$$;
commit;
