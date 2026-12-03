-- Preserve private weekly exclusions while allowing explicit per-meeting overrides.
-- Existing responses keep an empty override list; no existing selections are added.
begin;
alter table public.responses add column if not exists fixed_overrides jsonb not null default '[]'::jsonb check (jsonb_typeof(fixed_overrides)='array');
create or replace function public.when2meet_effective_slots(p_slots jsonb,p_fixed jsonb,p_overrides jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(s order by ord),'[]'::jsonb) from jsonb_array_elements(p_slots) with ordinality as t(s,ord)
 where p_overrides ? (s #>> '{}') or jsonb_array_length(public.when2meet_effective_slots(jsonb_build_array(s),p_fixed)) > 0;
$$;
revoke all on function public.when2meet_effective_slots(jsonb,jsonb,jsonb) from public, anon, authenticated;
create or replace function public.when2meet_api_base(p_path text, p_method text, p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  profile public.profiles;
  meeting public.meetings;
  item jsonb;
  normalized jsonb := '[]'::jsonb;
  selected jsonb;
  overrides jsonb := '[]'::jsonb;
  saved_version integer;
  requested_version integer;
  match text[];
  target_id text;
  response_suffix boolean;
  title text;
  first_date date;
  last_date date;
  first_hour integer;
  last_hour integer;
  counts jsonb;
  candidates jsonb;
  participants jsonb;
  mine jsonb;
  total integer;
  result jsonb;
begin
  if actor is null then raise exception '로그인 후 이용해 주세요.' using errcode = '22023'; end if;
  if length(p_payload::text) > 50000 then raise exception '요청 크기를 초과했어요.' using errcode = '22023'; end if;
  select * into strict profile from public.profiles where id = actor;

  if p_path = '/me' and p_method = 'GET' then
    return jsonb_build_object('authenticated', true, 'auth_mode', 'password', 'user', jsonb_build_object('id', actor, 'name', profile.name), 'fixed', profile.fixed_json, 'fixed_version', profile.fixed_version, 'features', jsonb_build_object('fixed_overrides', true));
  end if;
  if p_path = '/profile' and p_method = 'POST' then
    title := btrim(p_payload->>'name');
    if jsonb_typeof(p_payload->'name') is distinct from 'string' or title is null or length(title) not between 1 and 30 then raise exception '이름을 30자 이내로 입력해 주세요.' using errcode = '22023'; end if;
    update public.profiles set name = title where id = actor;
    return jsonb_build_object('user', jsonb_build_object('id', actor, 'name', title));
  end if;
  if p_path = '/fixed' and p_method = 'PUT' then
    if jsonb_typeof(p_payload->'items') is distinct from 'array' or not coalesce(p_payload->>'version' ~ '^[0-9]{1,9}$', false) then raise exception '고정 일정과 저장 버전을 확인해 주세요.' using errcode = '22023'; end if;
    if jsonb_array_length(p_payload->'items') > 50 then raise exception '고정 일정은 최대 50개까지 등록할 수 있어요.' using errcode = '22023'; end if;
    for item in select value from jsonb_array_elements(p_payload->'items') loop
      if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'name') is distinct from 'string' or coalesce(length(btrim(item->>'name')), 0) not between 1 and 40
        or not coalesce(item->>'weekday' ~ '^[0-6]$', false) or not coalesce(item->>'start' ~ '^[0-9]{1,4}$', false) or not coalesce(item->>'end' ~ '^[0-9]{1,4}$', false) then raise exception '고정 일정의 이름, 요일과 시간을 확인해 주세요.' using errcode = '22023'; end if;
      if (item->>'start')::integer >= (item->>'end')::integer or (item->>'end')::integer > 1440 or (item->>'start')::integer % 30 <> 0 or (item->>'end')::integer % 30 <> 0 then raise exception '고정 일정의 시간을 확인해 주세요.' using errcode = '22023'; end if;
      normalized := normalized || jsonb_build_array(jsonb_build_object('id', coalesce(nullif(left(item->>'id', 80), ''), gen_random_uuid()::text), 'name', btrim(item->>'name'), 'weekday', (item->>'weekday')::integer, 'start', (item->>'start')::integer, 'end', (item->>'end')::integer));
    end loop;
    update public.profiles set fixed_json = normalized, fixed_version = fixed_version + 1 where id = actor and fixed_version = (p_payload->>'version')::integer returning fixed_version into saved_version;
    if saved_version is null then raise exception '다른 창에서 일정이 변경됐어요. 새로고침 후 다시 저장해 주세요.'; end if;
    return jsonb_build_object('fixed', normalized, 'fixed_version', saved_version);
  end if;
  if p_path = '/meetings' and p_method = 'GET' then
    select coalesce(jsonb_agg(row_data order by created_at desc, id desc), '[]'::jsonb) into result from (
      select m.id, m.created_at, to_jsonb(m) || jsonb_build_object('response_count', (select count(*) from public.responses r where r.meeting_id = m.id)) row_data
      from public.meetings m where m.owner_id = actor or exists (select 1 from public.responses r where r.meeting_id = m.id and r.user_id = actor) order by m.created_at desc, m.id desc limit 100
    ) listed;
    return jsonb_build_object('meetings', result);
  end if;
  if p_path = '/meetings' and p_method = 'POST' then
    title := btrim(p_payload->>'title');
    if jsonb_typeof(p_payload->'title') is distinct from 'string' or title is null or length(title) not between 1 and 80 or not coalesce(p_payload->>'start_date' ~ '^\d{4}-\d{2}-\d{2}$', false) or not coalesce(p_payload->>'end_date' ~ '^\d{4}-\d{2}-\d{2}$', false)
      or not coalesce(p_payload->>'start_hour' ~ '^[0-9]{1,2}$', false) or not coalesce(p_payload->>'end_hour' ~ '^[0-9]{1,2}$', false) then raise exception '약속 이름과 날짜, 시간을 확인해 주세요.' using errcode = '22023'; end if;
    first_date := (p_payload->>'start_date')::date; last_date := (p_payload->>'end_date')::date; first_hour := (p_payload->>'start_hour')::integer; last_hour := (p_payload->>'end_hour')::integer;
    if first_date < (now() at time zone 'Asia/Seoul')::date or last_date - first_date not between 0 and 13 or first_hour < 0 or last_hour > 24 or first_hour >= last_hour then raise exception '오늘부터 최대 14일의 날짜와 시간 범위를 선택해 주세요.' using errcode = '22023'; end if;
    target_id := replace(gen_random_uuid()::text, '-', '');
    insert into public.meetings values (target_id, actor, title, first_date, last_date, first_hour, last_hour, now());
    return jsonb_build_object('id', target_id, 'path', '/m/' || target_id);
  end if;
  match := regexp_match(p_path, '^/meetings/([a-f0-9]{32})(/response)?$');
  if match is null then raise exception '요청한 기능을 찾을 수 없어요.' using errcode = '22023'; end if;
  target_id := match[1]; response_suffix := match[2] is not null;
  select m.* into meeting from public.meetings m where m.id = target_id;
  if not found then raise exception '약속 링크를 찾을 수 없어요. 주소를 다시 확인해 주세요.' using errcode = '22023'; end if;
  if response_suffix and p_method = 'PUT' then
    if jsonb_typeof(p_payload->'slots') is distinct from 'array' or not coalesce(p_payload->>'version' ~ '^[0-9]{1,9}$', false) then raise exception '선택한 시간과 저장 버전을 확인해 주세요.' using errcode = '22023'; end if;
    if jsonb_array_length(p_payload->'slots') > (meeting.end_date - meeting.start_date + 1) * (meeting.end_hour - meeting.start_hour) * 2 then raise exception '선택한 시간이 약속 범위를 벗어났어요.' using errcode = '22023'; end if;
    for item in select value from jsonb_array_elements(p_payload->'slots') loop
      if jsonb_typeof(item) <> 'string' or not (item #>> '{}') ~ '^\d{4}-\d{2}-\d{2}\|[0-9]{1,4}$' then raise exception '선택한 시간을 확인해 주세요.' using errcode = '22023'; end if;
      if split_part(item #>> '{}', '|', 1)::date not between meeting.start_date and meeting.end_date or split_part(item #>> '{}', '|', 2)::integer < meeting.start_hour * 60 or split_part(item #>> '{}', '|', 2)::integer >= meeting.end_hour * 60 or split_part(item #>> '{}', '|', 2)::integer % 30 <> 0 then raise exception '선택한 시간이 약속 범위를 벗어났어요.' using errcode = '22023'; end if;
    end loop;
    select * into profile from public.profiles where id = actor for share;
    selected := case when p_payload->'allow_fixed' = 'true'::jsonb then (select coalesce(jsonb_agg(value order by value), '[]'::jsonb) from (select distinct value from jsonb_array_elements(p_payload->'slots')) unique_slots) else public.when2meet_effective_slots(p_payload->'slots', profile.fixed_json) end;
    select coalesce(jsonb_agg(value), '[]'::jsonb) into overrides from jsonb_array_elements(selected) where not (public.when2meet_effective_slots(selected,profile.fixed_json) ? (value #>> '{}'));
    requested_version := (p_payload->>'version')::integer;
    insert into public.responses as existing (meeting_id, user_id, slots_json, fixed_overrides) values (meeting.id, actor, selected, overrides)
      on conflict (meeting_id, user_id) do update set slots_json = excluded.slots_json, fixed_overrides = excluded.fixed_overrides, version = existing.version + 1, updated_at = now() where existing.version = requested_version returning version into saved_version;
    if saved_version is null then raise exception '다른 창에서 참여 정보가 바뀌었어요. 새로고침 후 다시 제출해 주세요.'; end if;
    return jsonb_build_object('slots', selected, 'version', saved_version);
  end if;
  if response_suffix or p_method <> 'GET' then raise exception '요청한 기능을 찾을 수 없어요.' using errcode = '22023'; end if;
  select count(*) into total from public.responses r join public.profiles p on p.id=r.user_id where r.meeting_id=meeting.id and jsonb_array_length(public.when2meet_effective_slots(r.slots_json,p.fixed_json,r.fixed_overrides)) > 0;
  select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'slots', public.when2meet_effective_slots(r.slots_json, p.fixed_json, r.fixed_overrides)) order by r.updated_at, r.user_id), '[]'::jsonb) into participants from public.responses r join public.profiles p on p.id = r.user_id where r.meeting_id = meeting.id and jsonb_array_length(public.when2meet_effective_slots(r.slots_json,p.fixed_json,r.fixed_overrides)) > 0;
  select jsonb_build_object('slots', public.when2meet_effective_slots(r.slots_json,p.fixed_json,r.fixed_overrides), 'version', r.version) into mine from public.responses r join public.profiles p on p.id=r.user_id where r.meeting_id = meeting.id and r.user_id = actor;
  with availability as (
    select r.user_id, public.when2meet_effective_slots(r.slots_json, p.fixed_json, r.fixed_overrides) slots from public.responses r join public.profiles p on p.id = r.user_id where r.meeting_id = meeting.id
  ), timeline as (
    select date_value::date slot_date, minute, date_value::date::text || '|' || minute::text slot from generate_series(meeting.start_date::timestamp, meeting.end_date::timestamp, interval '1 day') date_value cross join generate_series(meeting.start_hour * 60, meeting.end_hour * 60 - 30, 30) minute
  ), cells as (
    select t.*, array(select a.user_id from availability a where a.slots ? t.slot order by a.user_id) members from timeline t
  ), boundaries as (
    select *, case when lag(members) over (partition by slot_date order by minute) is not distinct from members then 0 else 1 end boundary from cells
  ), grouped as (
    select *, sum(boundary) over (partition by slot_date order by minute) segment from boundaries
  ), ranges as (
    select slot_date, min(minute) start_minute, max(minute) + 30 end_minute, cardinality(members) amount from grouped where cardinality(members) > 0 group by slot_date, segment, members
  ) select (select coalesce(jsonb_object_agg(slot, cardinality(members)), '{}'::jsonb) from cells), (select coalesce(jsonb_agg(jsonb_build_object('date', slot_date, 'start', start_minute, 'end', end_minute, 'count', amount) order by amount desc, slot_date, start_minute), '[]'::jsonb) from (select * from ranges order by amount desc, slot_date, start_minute limit 8) ranked) into counts, candidates;
  return jsonb_build_object('meeting', to_jsonb(meeting), 'counts', counts, 'candidates', candidates, 'participants', participants, 'total', total, 'mine', mine);
end;
$$;
revoke all on function public.when2meet_api_base(text,text,jsonb) from public, anon, authenticated;
create or replace function public.when2meet_api(p_path text, p_method text, p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.meetings;
  secret public.meeting_deletion_secrets;
  route text[];
  pass text;
  result jsonb;
  original public.meetings;
  saved_id text;
  item jsonb;
  clean_slots jsonb;
begin
  if actor is null then raise exception '로그인 후 이용해 주세요.' using errcode = '22023'; end if;
  if length(p_payload::text) > 50000 then raise exception '요청 크기를 초과했어요.' using errcode = '22023'; end if;
  if p_path = '/saved-schedules' and p_method = 'GET' then
    select coalesce(jsonb_agg(to_jsonb(s) - 'user_id' - 'deleted_at' order by s.created_at desc, s.id desc), '[]'::jsonb)
      into result from public.saved_schedules s where s.user_id = actor and s.deleted_at is null;
    return jsonb_build_object('schedules', result);
  end if;
  if p_path = '/saved-schedules' and p_method = 'POST' then
    if jsonb_typeof(p_payload->'name') is distinct from 'string' or length(btrim(p_payload->>'name')) not between 1 and 60 then
      raise exception '저장할 일정 이름을 60자 이내로 입력해 주세요.' using errcode = '22023';
    end if;
    select * into original from public.meetings m where m.id = p_payload->>'meeting_id' and m.deleted_at is null for share;
    if not found then raise exception '약속 링크를 찾을 수 없어요.' using errcode = '22023'; end if;
    if jsonb_typeof(p_payload->'slots') is distinct from 'array' then raise exception '저장할 시간을 확인해 주세요.' using errcode = '22023'; end if;
    if jsonb_array_length(p_payload->'slots') > (original.end_date-original.start_date+1)*(original.end_hour-original.start_hour)*2 then
      raise exception '저장할 시간이 약속 범위를 벗어났어요.' using errcode = '22023';
    end if;
    for item in select value from jsonb_array_elements(p_payload->'slots') loop
      if jsonb_typeof(item) <> 'string' or not (item #>> '{}') ~ '^\d{4}-\d{2}-\d{2}\|[0-9]{1,4}$' then
        raise exception '저장할 시간을 확인해 주세요.' using errcode = '22023';
      end if;
      if split_part(item #>> '{}','|',1)::date not between original.start_date and original.end_date
        or split_part(item #>> '{}','|',2)::integer < original.start_hour*60
        or split_part(item #>> '{}','|',2)::integer >= original.end_hour*60
        or split_part(item #>> '{}','|',2)::integer % 30 <> 0 then
        raise exception '저장할 시간이 약속 범위를 벗어났어요.' using errcode = '22023';
      end if;
    end loop;
    perform 1 from public.profiles where id=actor for update;
    if (select count(*) from public.saved_schedules where user_id=actor and deleted_at is null) >= 30 then
      raise exception '일정은 최대 30개까지 저장할 수 있어요. 사용하지 않는 일정을 지워 주세요.' using errcode = '22023';
    end if;
    if p_payload->'allow_fixed' = 'true'::jsonb then
      select coalesce(jsonb_agg(value order by value), '[]'::jsonb) into clean_slots from (select distinct value from jsonb_array_elements(p_payload->'slots')) unique_slots;
    else
      select public.when2meet_effective_slots(p_payload->'slots', fixed_json) into clean_slots from public.profiles where id=actor;
    end if;
    saved_id := replace(gen_random_uuid()::text,'-','');
    insert into public.saved_schedules(id,user_id,name,start_date,end_date,start_hour,end_hour,slots)
      values(saved_id,actor,btrim(p_payload->>'name'),original.start_date,original.end_date,original.start_hour,original.end_hour,clean_slots);
    return jsonb_build_object('id',saved_id);
  end if;
  route := regexp_match(p_path, '^/saved-schedules/([a-f0-9]{32})$');
  if route is not null and p_method='DELETE' then
    update public.saved_schedules set deleted_at=now() where id=route[1] and user_id=actor and deleted_at is null returning id into saved_id;
    if not found then raise exception '저장한 일정을 찾을 수 없어요.' using errcode = '22023'; end if;
    return jsonb_build_object('deleted',true);
  end if;
  if p_path = '/meetings' and p_method = 'POST' then
    pass := p_payload->>'delete_password';
    if jsonb_typeof(p_payload->'delete_password') is distinct from 'string' or pass is null or length(pass) not between 8 and 128 then
      raise exception '삭제 비밀번호는 8~128자로 입력해 주세요.' using errcode = '22023';
    end if;
    result := public.when2meet_api_base(p_path, p_method, p_payload);
    insert into public.meeting_deletion_secrets (meeting_id, password_hash)
      values (result->>'id', extensions.crypt(encode(extensions.digest(pass, 'sha256'), 'hex'), extensions.gen_salt('bf', 10)));
    return result;
  end if;
  if p_path = '/meetings' and p_method = 'GET' then
    select coalesce(jsonb_agg(row_data order by created_at desc, id desc), '[]'::jsonb) into result from (
      select m.id, m.created_at, to_jsonb(m) - 'deleted_at' || jsonb_build_object(
        'can_delete', m.owner_id = actor,
        'has_delete_password', exists(select 1 from public.meeting_deletion_secrets s where s.meeting_id = m.id),
        'response_count', (select count(*) from public.responses r join public.profiles p on p.id=r.user_id where r.meeting_id = m.id and jsonb_array_length(public.when2meet_effective_slots(r.slots_json,p.fixed_json,r.fixed_overrides)) > 0)) row_data
      from public.meetings m where m.deleted_at is null and (m.owner_id = actor or exists (select 1 from public.responses r where r.meeting_id = m.id and r.user_id = actor))
      order by m.created_at desc, m.id desc limit 100
    ) listed;
    return jsonb_build_object('meetings', result);
  end if;
  route := regexp_match(p_path, '^/meetings/([a-f0-9]{32})(/response|/delete-password)?$');
  if route is not null then
    -- Serialize deletion with edits, and serialize password attempts per meeting.
    select * into target from public.meetings m where m.id = route[1] for update;
    if not found or (target.deleted_at is not null and p_method <> 'DELETE') then
      raise exception '약속 링크를 찾을 수 없어요. 주소를 다시 확인해 주세요.' using errcode = '22023';
    end if;
    if (route[2] is null and p_method = 'DELETE') or (route[2] = '/delete-password' and p_method = 'POST') then
      if target.owner_id <> actor then raise exception '약속을 만든 사람만 삭제할 수 있어요.' using errcode = '22023'; end if;
      pass := p_payload->>'password';
      if jsonb_typeof(p_payload->'password') is distinct from 'string' or pass is null or length(pass) not between 8 and 128 then
        raise exception '삭제 비밀번호는 8~128자로 입력해 주세요.' using errcode = '22023';
      end if;
      select * into secret from public.meeting_deletion_secrets where meeting_id = target.id;
      if route[2] = '/delete-password' then
        if found then raise exception '이미 삭제 비밀번호가 설정돼 있어요.' using errcode = '22023'; end if;
        insert into public.meeting_deletion_secrets (meeting_id, password_hash)
          values (target.id, extensions.crypt(encode(extensions.digest(pass, 'sha256'), 'hex'), extensions.gen_salt('bf', 10)));
        return jsonb_build_object('ok', true);
      end if;
      if not found then raise exception '먼저 삭제 비밀번호를 설정해 주세요.' using errcode = '22023'; end if;
      if secret.failures >= 5 and secret.reset_at > now() then
        return jsonb_build_object('error', '비밀번호 확인 횟수를 초과했어요. 15분 뒤 다시 시도해 주세요.');
      end if;
      if extensions.crypt(encode(extensions.digest(pass, 'sha256'), 'hex'), secret.password_hash) <> secret.password_hash then
        update public.meeting_deletion_secrets set failures = case when reset_at <= now() then 1 else failures + 1 end,
          reset_at = case when reset_at <= now() then now() + interval '15 minutes' else reset_at end where meeting_id = target.id;
        -- Return errors so PostgreSQL commits the failed-attempt counter.
        return jsonb_build_object('error', '삭제 비밀번호를 확인해 주세요.');
      end if;
      update public.meetings set deleted_at = coalesce(deleted_at, now()) where id = target.id;
      return jsonb_build_object('deleted', true);
    end if;
    if route[2] = '/delete-password' then raise exception '요청한 기능을 찾을 수 없어요.' using errcode = '22023'; end if;
    result := public.when2meet_api_base(p_path, p_method, p_payload);
    if route[2] is null and p_method = 'GET' then
      result := jsonb_set(result, '{meeting}', (result->'meeting') - 'deleted_at') || jsonb_build_object(
        'can_delete', target.owner_id = actor,
        'has_delete_password', exists(select 1 from public.meeting_deletion_secrets s where s.meeting_id = target.id));
    end if;
    return result;
  end if;
  return public.when2meet_api_base(p_path, p_method, p_payload);
end;
$$;
revoke all on function public.when2meet_api(text,text,jsonb) from public, anon;
grant execute on function public.when2meet_api(text,text,jsonb) to authenticated;
commit;
