-- Extend the existing range and request budget without changing data or grants.
begin;
do $$
declare item record; definition text; target regprocedure;
begin
 for item in select conname from pg_constraint where conrelid='public.meetings'::regclass and contype='c' and pg_get_constraintdef(oid) like '%end_date - start_date%' loop
  execute format('alter table public.meetings drop constraint %I',item.conname);
 end loop;
 alter table public.meetings add constraint meetings_date_span_check check (end_date-start_date between 0 and 61);
 foreach target in array array['public.when2meet_api_base(text,text,jsonb)'::regprocedure,'public.when2meet_api(text,text,jsonb)'::regprocedure] loop
  select pg_get_functiondef(target) into definition;
  definition := replace(definition,'last_date - first_date not between 0 and 13','last_date - first_date not between 0 and 61');
  definition := replace(definition,'최대 14일','최대 62일');
  definition := replace(definition,'> 50000','> 100000');
  execute definition;
 end loop;
end;
$$;
commit;
