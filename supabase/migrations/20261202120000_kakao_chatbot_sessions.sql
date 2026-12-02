-- 카카오톡 상담 챗봇의 진행 상태(품목·지역 이름·사진 장수·현재 단계)를 서버가 바뀌어도 이어가도록 보관.
-- 사진 주소, 채팅 원문, 상세 주소, 연락처는 저장하지 않는다. 사용자 키는 서버에서 SHA-256으로 바꾼 값만 받는다.
create schema chatbot_private;
revoke all on schema chatbot_private from public;
grant usage on schema chatbot_private to anon, authenticated;

create table chatbot_private.kakao_sessions (
  user_key text primary key check (user_key ~ '^[0-9a-f]{64}$'),
  state jsonb not null check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 2048),
  updated_at timestamptz not null default now()
);
create index kakao_sessions_updated_at on chatbot_private.kakao_sessions (updated_at);
alter table chatbot_private.kakao_sessions enable row level security;
revoke all on table chatbot_private.kakao_sessions from public, anon, authenticated;

create function chatbot_private.load_session(p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select state from chatbot_private.kakao_sessions
  where user_key = p_key and updated_at > now() - interval '30 minutes';
$$;
revoke all on function chatbot_private.load_session(text) from public, anon, authenticated;
grant execute on function chatbot_private.load_session(text) to anon, authenticated;

create function chatbot_private.save_session(p_key text, p_state jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into chatbot_private.kakao_sessions (user_key, state, updated_at) values (p_key, p_state, now())
  on conflict (user_key) do update set state = excluded.state, updated_at = now();
  -- 하루 지난 상담 상태는 지움
  delete from chatbot_private.kakao_sessions where updated_at < now() - interval '1 day';
$$;
revoke all on function chatbot_private.save_session(text, jsonb) from public, anon, authenticated;
grant execute on function chatbot_private.save_session(text, jsonb) to anon, authenticated;

create function public.load_kakao_chat_session(p_key text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select chatbot_private.load_session(p_key);
$$;
revoke all on function public.load_kakao_chat_session(text) from public, anon, authenticated;
grant execute on function public.load_kakao_chat_session(text) to anon, authenticated;

create function public.save_kakao_chat_session(p_key text, p_state jsonb)
returns void language sql security invoker set search_path = '' as $$
  select chatbot_private.save_session(p_key, p_state);
$$;
revoke all on function public.save_kakao_chat_session(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_kakao_chat_session(text, jsonb) to anon, authenticated;
