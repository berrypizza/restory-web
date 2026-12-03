-- 카카오톡 챗봇 상담은 번호를 남기기 전에도 접수함에 올린다.
-- 고객이 사진을 보내고 번호 없이 상담원 채팅으로 넘어가면 접수가 사라지던 문제를 막는다.
-- 카카오 접수(kakao_chat)만 번호 없이 들어올 수 있고, 번호는 나중에 같은 접수에 채운다.
alter table public.customer_intakes add column kakao_chat boolean not null default false;

alter table public.customer_intakes drop constraint intake_lifecycle;
alter table public.customer_intakes add constraint intake_lifecycle check (
  (scheduled_at is null and job_id is null and customer_name is not null and (phone is not null or kakao_chat)
   and address is not null and item is not null) or
  (scheduled_at is not null and customer_name is null and phone is null and address is null
   and item is null and notes is null)
);

-- 같은 접수 번호로 여러 번 불러도 됨: 처음엔 새 접수를 만들고, 그 뒤로는 번호·지역·메모를 고치고 사진은 6장까지 이어 붙임.
-- 사이트 접수나 일정이 잡힌 접수는 건드리지 않음. 직원이 확인한 방문 주소는 덮어쓰지 않음.
create function intake_private.save_kakao_request(p_id uuid, p_phone text, p_address text, p_item text,
  p_notes text, p_photos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  digits text := nullif(regexp_replace(coalesce(p_phone,''), '[[:space:]()-]', '', 'g'), '');
  request public.customer_intakes%rowtype;
  clean_notes text;
  attachment jsonb;
  jpeg bytea;
  thumb bytea;
  number smallint;
begin
  if digits is not null then digits := regexp_replace(digits, '^\+820?', '0'); end if;
  p_address := btrim(p_address);
  p_item := btrim(p_item);
  clean_notes := nullif(btrim(replace(coalesce(p_notes,''), '<!--RESTORY_', 'RESTORY_')), '');
  if p_id is null or (digits is not null and digits !~ '^(0[1-9][0-9]{7,9}|050[0-9]{9})$') or
     coalesce(length(p_address),0) not between 2 and 250 or
     coalesce(length(p_item),0) not between 1 and 100 or
     length(coalesce(p_notes,'')) > 800 or
     jsonb_typeof(p_photos) is distinct from 'array' or jsonb_array_length(p_photos) > 6 then
    raise exception 'invalid_intake' using errcode = '22023';
  end if;

  insert into public.customer_intakes (id, customer_name, phone, address, item, notes, photo_count, kakao_chat)
  values (p_id, '카카오톡 고객', digits, p_address, p_item, clean_notes, 0, true)
  on conflict (id) do nothing;
  select * into strict request from public.customer_intakes where id = p_id for update;
  if not request.kakao_chat or request.scheduled_at is not null then return; end if;
  -- 번호까지 받은 접수는 번호 없는 (늦게 도착한) 저장으로 되돌리지 않음
  if digits is null and request.phone is not null then return; end if;

  number := request.photo_count;
  for attachment in select value from jsonb_array_elements(p_photos) loop
    exit when number >= 6;
    if coalesce(length(attachment->>'image'),0) not between 8 and 586668 or
       coalesce(length(attachment->>'thumbnail'),0) not between 8 and 29336 then
      raise exception 'invalid_photo_size' using errcode = '22023';
    end if;
    jpeg := decode(attachment->>'image','base64');
    thumb := decode(attachment->>'thumbnail','base64');
    if substr(jpeg,1,3) <> decode('ffd8ff','hex') or substr(jpeg,length(jpeg)-1) <> decode('ffd9','hex')
       or substr(thumb,1,3) <> decode('ffd8ff','hex') or substr(thumb,length(thumb)-1) <> decode('ffd9','hex')
       or length(jpeg) > 440000 or length(thumb) > 22000 then
      raise exception 'invalid_jpeg' using errcode = '22023';
    end if;
    number := number + 1;
    insert into public.customer_intake_photos(request_id, photo_number, image, thumbnail) values (p_id, number, jpeg, thumb);
  end loop;

  update public.customer_intakes set
    phone = coalesce(digits, phone),
    address = case when address_confirmed is true then address else p_address end,
    item = p_item,
    notes = clean_notes,
    photo_count = number
  where id = p_id;
end;
$$;
revoke all on function intake_private.save_kakao_request(uuid,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function intake_private.save_kakao_request(uuid,text,text,text,text,jsonb) to anon, authenticated;

create function public.save_kakao_intake(p_id uuid, p_phone text, p_address text, p_item text,
  p_notes text, p_photos jsonb default '[]')
returns void language sql security invoker set search_path = '' as $$
  select intake_private.save_kakao_request(p_id, p_phone, p_address, p_item, p_notes, p_photos);
$$;
revoke all on function public.save_kakao_intake(uuid,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.save_kakao_intake(uuid,text,text,text,text,jsonb) to anon, authenticated;
