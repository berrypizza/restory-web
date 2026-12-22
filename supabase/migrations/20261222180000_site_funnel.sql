-- 관리자 '유입 흐름' 화면. 하루에 기기 한 대 = 한 줄. 이름·연락처·IP는 저장하지 않는다.
create table public.site_visits (
  day date not null,
  visitor uuid not null,
  source text not null check (source ~ '^[a-z_]{2,16}$'),
  tag text not null default '' check (char_length(tag) <= 60),
  path text not null check (char_length(path) between 1 and 200),
  first_at timestamptz not null default now(),
  kakao_at timestamptz,
  phone_at timestamptz,
  request_at timestamptz,
  intake_at timestamptz,
  primary key (day, visitor)
);
comment on table public.site_visits is '손님 사이트 방문. visitor는 24시간 뒤 사라지는 임의 번호';

-- 이 화면을 만들기 전 기록. Vercel 방문 분석에서 옮겨 온 하루 합계라 기기별 줄이 없다.
create table public.site_visit_history (
  day date not null,
  source text not null check (source ~ '^[a-z_]{2,16}$'),
  path text not null check (char_length(path) between 1 and 200),
  visits integer not null default 0 check (visits >= 0),
  contacts integer not null default 0 check (contacts >= 0),
  kakao integer not null default 0 check (kakao >= 0),
  phone integer not null default 0 check (phone >= 0),
  request integer not null default 0 check (request >= 0),
  primary key (day, source, path)
);

alter table public.site_visits enable row level security;
alter table public.site_visit_history enable row level security;
revoke all on public.site_visits, public.site_visit_history from public, anon, authenticated;

create function public.record_site_visit(p_visitor uuid, p_source text, p_tag text, p_path text, p_goal text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_visitor is null or (p_goal is not null and p_goal not in ('kakao', 'phone', 'request', 'intake')) then
    raise exception 'invalid visit' using errcode = '22023';
  end if;
  -- 공개 키로 부를 수 있는 함수라 하루에 새로 생기는 줄 수를 막아 둔다 (평소 100~200줄)
  if not exists (select 1 from public.site_visits v where v.day = today and v.visitor = p_visitor)
    and (select count(*) from public.site_visits v where v.day = today) >= 5000 then
    return;
  end if;
  insert into public.site_visits as v (day, visitor, source, tag, path, kakao_at, phone_at, request_at, intake_at)
  values (today, p_visitor, p_source, coalesce(p_tag, ''), p_path,
    case when p_goal = 'kakao' then now() end, case when p_goal = 'phone' then now() end,
    case when p_goal = 'request' then now() end, case when p_goal = 'intake' then now() end)
  on conflict (day, visitor) do update set
    kakao_at = coalesce(v.kakao_at, excluded.kakao_at),
    phone_at = coalesce(v.phone_at, excluded.phone_at),
    request_at = coalesce(v.request_at, excluded.request_at),
    intake_at = coalesce(v.intake_at, excluded.intake_at);
  -- 아침에 그냥 들어왔다가 오후에 광고로 다시 온 손님은 알 수 있는 길로 바꿔 센다
  if p_goal is null and p_source <> 'direct' then
    update public.site_visits v set source = p_source, tag = coalesce(p_tag, ''), path = p_path
    where v.day = today and v.visitor = p_visitor and v.source = 'direct'
      and v.kakao_at is null and v.phone_at is null and v.request_at is null and v.intake_at is null;
  end if;
end $$;

create function public.site_funnel_report(p_from date, p_to date, p_before_from date default null, p_before_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.intake_staff s where s.user_id = (select auth.uid()) and s.role = 'admin') then
    raise exception 'manager only' using errcode = '42501';
  end if;
  with spans(part, a, b) as (
    values ('now', p_from, p_to), ('before', p_before_from, p_before_to)
  ), rows as (
    select s.part, v.source, v.tag, v.path, 1 as visits,
      (coalesce(v.kakao_at, v.phone_at, v.request_at, v.intake_at) is not null)::int as contacts,
      (v.kakao_at is not null)::int as kakao, (v.phone_at is not null)::int as phone,
      (coalesce(v.request_at, v.intake_at) is not null)::int as request, (v.intake_at is not null)::int as intake
    from spans s join public.site_visits v on v.day between s.a and s.b
    union all
    select s.part, h.source, '', h.path, h.visits, h.contacts, h.kakao, h.phone, h.request, 0
    from spans s join public.site_visit_history h on h.day between s.a and s.b
  ), grouped as (
    select part, jsonb_build_array(source, tag, path, sum(visits), sum(contacts), sum(kakao), sum(phone), sum(request), sum(intake)) as line
    from rows group by part, source, tag, path
  )
  select jsonb_build_object(
    'now', coalesce((select jsonb_agg(line) from grouped where part = 'now'), '[]'::jsonb),
    'before', coalesce((select jsonb_agg(line) from grouped where part = 'before'), '[]'::jsonb),
    'first', least((select min(day) from public.site_visits), (select min(day) from public.site_visit_history)),
    'live', (select min(day) from public.site_visits)
  ) into result;
  return result;
end $$;

revoke all on function public.record_site_visit(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_site_visit(uuid, text, text, text, text) to anon, authenticated;
revoke all on function public.site_funnel_report(date, date, date, date) from public, anon, authenticated;
grant execute on function public.site_funnel_report(date, date, date, date) to authenticated;
