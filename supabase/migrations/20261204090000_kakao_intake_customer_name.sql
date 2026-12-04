-- 카카오톡 챗봇 접수에 고객이 번호와 함께 적은 이름을 남긴다 ("010-1234-5678 홍길동").
-- 모든 카톡 접수가 '카카오톡 고객'으로 떠서 담당자가 카카오톡 채널 채팅에서 같은 고객을 찾지 못하던 문제를 고친다.
-- 이름을 안 적으면 '카톡 고객 (이름 미입력)'. p_name은 선택 인자라 이름을 보내지 않는 예전 코드도 그대로 동작한다.
begin;

drop function public.save_kakao_intake(uuid,text,text,text,text,jsonb);
drop function intake_private.save_kakao_request(uuid,text,text,text,text,jsonb);

create function intake_private.save_kakao_request(p_id uuid, p_phone text, p_address text, p_item text,
  p_notes text, p_photos jsonb, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  digits text := nullif(regexp_replace(coalesce(p_phone,''), '[[:space:]()-]', '', 'g'), '');
  clean_name text := nullif(btrim(coalesce(p_name,'')), '');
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
     (clean_name is not null and length(clean_name) > 20) or
     jsonb_typeof(p_photos) is distinct from 'array' or jsonb_array_length(p_photos) > 6 then
    raise exception 'invalid_intake' using errcode = '22023';
  end if;

  insert into public.customer_intakes (id, customer_name, phone, address, item, notes, photo_count, kakao_chat)
  values (p_id, coalesce(clean_name, '카톡 고객 (이름 미입력)'), digits, p_address, p_item, clean_notes, 0, true)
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
    customer_name = coalesce(clean_name, customer_name),
    phone = coalesce(digits, phone),
    address = case when address_confirmed is true then address else p_address end,
    item = p_item,
    notes = clean_notes,
    photo_count = number
  where id = p_id;
end;
$$;
revoke all on function intake_private.save_kakao_request(uuid,text,text,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function intake_private.save_kakao_request(uuid,text,text,text,text,jsonb,text) to anon, authenticated;

create function public.save_kakao_intake(p_id uuid, p_phone text, p_address text, p_item text,
  p_notes text, p_photos jsonb default '[]', p_name text default null)
returns void language sql security invoker set search_path = '' as $$
  select intake_private.save_kakao_request(p_id, p_phone, p_address, p_item, p_notes, p_photos, p_name);
$$;
revoke all on function public.save_kakao_intake(uuid,text,text,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.save_kakao_intake(uuid,text,text,text,text,jsonb,text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
