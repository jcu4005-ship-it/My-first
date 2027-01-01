-- 상품 문의 보완 (D-076): 연락처 우회 막기, 판매가 멈춘 상품의 문의 닫기. 이미 저장된 문의는 지우지 않는다

-- 연락처로 보이는 글의 종류. 없으면 null. 날짜, 시각, 금액, 사람 수가 걸리지 않게 좁게 잡는다
create function private.contact_reason(p_text text)
returns text language plpgsql immutable set search_path = '' as $$
declare t text := lower(normalize(coalesce(p_text, ''), nfkc)); -- 전각 숫자와 기호를 보통 글자로
begin
  if t ~ '(^|[^0-9])(\+?82[^0-9]{0,2}1|01)[016789][^0-9]{0,4}[0-9]{3,4}[^0-9]{0,4}[0-9]{4}([^0-9]|$)' -- 010-1234-5678, 010/1234/5678, 010에 1234에 5678
     or t ~ '(^|[^0-9])01[016789]([^0-9가-힣]{0,2}[0-9]){7,8}([^0-9]|$)'                               -- 01012 345 678
     or t ~ '(^|[^0-9])0[^0-9가-힣]{1,2}1[^0-9가-힣]{1,2}[016789]([^0-9가-힣]{1,2}[0-9]){7,8}([^0-9]|$)' -- 0 1 0 1 2 3 4 5 6 7 8
     or t ~ '(0|공|영) ?(1|일) ?(0|공|영)([-. /]{0,2}[0-9공영일이삼사오육륙칠팔구]){7,8}'               -- 공일공 일이삼사 오육칠팔, 010-일이삼사-5678
     or t ~ '(^|[^0-9])0(2|3[1-3]|4[1-4]|5[1-5]|6[1-4]|70|50[0-9])[-.)/ ]{1,2}[0-9]{3,4}[-./][0-9]{4}([^0-9]|$)'
     or t ~ '(^|[^0-9])(1544|1566|1577|1588|1599|1644|1661|1666|1670|1688)[-. ][0-9]{4}([^0-9]|$)' then return 'phone'; end if;
  if t ~ '[a-z0-9._%+-]+ ?(@|\[at\]|\(at\)) ?[a-z0-9-]+ ?(\.|점|닷) ?[a-z]{2,}'
     or t ~ '골뱅이 ?(naver|gmail|daum|hanmail|kakao|nate|네이버|지메일|한메일)' then return 'email'; end if;
  if t ~ '(open\.kakao|오픈 ?(채팅|톡)|플친|친추|@[a-z0-9._]{3,})'
     or t ~ '(카톡|카카오톡|카카오|깨톡|kakao ?(talk)?|텔레그램|telegram|위챗|wechat|라인|인스타(그램)?|insta(gram)?|디엠|dm) ?(아이디|id|계정|주소)[^가-힣a-z0-9]{0,3}(는|은|가)?[^가-힣a-z0-9]{0,3}[a-z0-9._-]{3,}'
     or t ~ '(카톡|카카오톡|깨톡|kakao ?(talk)?|텔레그램|telegram|위챗|wechat|인스타(그램)?|insta(gram)?)[^가-힣a-z0-9]{0,3}[a-z._-]*[0-9_][a-z0-9._-]{2,}'
     or t ~ '(카톡|카카오톡|깨톡|텔레그램|디엠|dm)(으로|로|을)? ?(연락|추가|주세요|주시|하세요)' then return 'messenger'; end if;
  if t ~ '(https?:|www\.)' or t ~ '[a-z0-9-]{2,}\.(com|net|org|kr|co|io|me|ly|ee|gg|shop|site|link|page|app|xyz|tv|be|blog)(/|[^a-z0-9]|$)' then return 'link'; end if;
  return null;
end;
$$;
revoke all on function private.contact_reason(text) from public, anon, authenticated;
create or replace function private.has_contact(p_text text)
returns boolean language sql immutable set search_path = '' as $$ select private.contact_reason(p_text) is not null $$;

create function private.reject_contact(p_text text)
returns void language plpgsql immutable set search_path = '' as $$
declare v text := private.contact_reason(p_text);
begin
  if v is not null then
    raise exception '%', case v when 'phone' then '전화번호로 보이는 숫자가 있어요' when 'email' then '이메일 주소는 적을 수 없어요'
                              when 'messenger' then '메신저 아이디나 메신저로 연락하자는 말은 적을 수 없어요' else '인터넷 주소는 적을 수 없어요' end
      || '. 지우고 다시 보내 주세요. 연락처는 예약이 확정되면 주고받을 수 있어요' using errcode = '22023', hint = 'contact_' || v;
  end if;
end;
$$;
revoke all on function private.reject_contact(text) from public, anon, authenticated;

-- 막은 횟수. 날짜, 누구 쪽인지, 종류, 숫자만 둔다 (글과 회원은 저장하지 않는다)
create table public.inquiry_block_days (
  day date not null,
  side text not null check (side in ('customer', 'provider')),
  reason text not null check (reason in ('phone', 'email', 'messenger', 'link')),
  blocked integer not null default 0 check (blocked >= 0),
  primary key (day, side, reason)
);
alter table public.inquiry_block_days enable row level security;
revoke all on public.inquiry_block_days from public, anon, authenticated;
create function public.record_inquiry_block(p_side text, p_reason text)
returns void language sql security definer set search_path = '' as $$
  insert into public.inquiry_block_days as b (day, side, reason, blocked) values ((now() at time zone 'Asia/Seoul')::date, p_side, p_reason, 1)
  on conflict (day, side, reason) do update set blocked = b.blocked + 1
$$;
revoke all on function public.record_inquiry_block(text, text) from public, anon, authenticated;
grant execute on function public.record_inquiry_block(text, text) to service_role;
create function public.admin_inquiry_blocks()
returns table (reason text, customer bigint, provider bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select b.reason, coalesce(sum(b.blocked) filter (where b.side = 'customer'), 0)::bigint, coalesce(sum(b.blocked) filter (where b.side = 'provider'), 0)::bigint
                 from public.inquiry_block_days b where b.day > (now() at time zone 'Asia/Seoul')::date - 30 group by b.reason order by 1;
end;
$$;
revoke all on function public.admin_inquiry_blocks() from public, anon;
grant execute on function public.admin_inquiry_blocks() to authenticated;

create or replace function public.ask_product_inquiry(p_slug text, p_question text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_text text := btrim(coalesce(p_question, ''));
  p public.products;
  v_title text;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then raise exception '이용할 수 없는 계정이에요' using errcode = '42501'; end if;
  if char_length(v_text) not between 5 and 500 then raise exception '질문은 5자 이상 500자 이하로 적어 주세요' using errcode = '22023'; end if;
  perform private.reject_contact(v_text);
  -- 판매를 멈추는 처리와 겹치면 차례를 기다렸다가 멈춘 상태를 본다
  perform 1 from public.provider_profiles pp where pp.user_id = (select x.provider_id from public.products x where x.slug = p_slug) for share;
  select * into p from public.products where slug = p_slug for share;
  if not found or not private.product_is_public(p.id) then raise exception '지금은 판매하지 않는 상품이라 문의할 수 없어요' using errcode = 'P0002'; end if;
  if v_user in (select private.product_participants(p.id)) then raise exception '내 상품에는 문의할 수 없어요' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('inquiry:' || v_user::text, 0)); -- 여러 번 눌러도 하루 개수를 넘지 않게
  if (select count(*) from public.product_inquiries where customer_id = v_user and asked_at > now() - interval '24 hours') >= 10 then
    raise exception '문의는 하루 10개까지 보낼 수 있어요. 내일 다시 보내 주세요' using errcode = '22023';
  end if;
  select title into v_title from public.product_versions where id = p.published_version_id;
  begin
    insert into public.product_inquiries (product_id, provider_id, customer_id, product_title, question)
    values (p.id, p.provider_id, v_user, v_title, v_text) returning id into v_id;
  exception when unique_violation then
    raise exception '이 상품에는 답변을 기다리는 문의가 이미 있어요' using errcode = '22023';
  end;
  perform private.notify(p.provider_id, 'inquiry.asked', '새 상품 문의가 도착했어요', '"' || left(v_title, 40) || '"', '/provider/inquiries');
  return v_id;
end;
$$;

create or replace function public.answer_product_inquiry(p_id uuid, p_answer text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_text text := btrim(coalesce(p_answer, ''));
  q public.product_inquiries;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and status = 'active') then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into q from public.product_inquiries where id = p_id and provider_id = auth.uid() for update;
  if not found then raise exception '문의를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if q.status <> 'waiting' then raise exception '이미 답했거나 닫힌 문의예요' using errcode = '22023'; end if;
  if char_length(v_text) not between 2 and 1000 then raise exception '답변은 2자 이상 1000자 이하로 적어 주세요' using errcode = '22023'; end if;
  perform private.reject_contact(v_text);
  update public.product_inquiries set answer = v_text, status = 'answered', answered_at = now() where id = q.id;
  perform private.notify(q.customer_id, 'inquiry.answered', '상품 문의에 답변이 도착했어요', '"' || left(q.product_title, 40) || '"', '/me/inquiries');
end;
$$;

-- 판매가 멈추면(상품 보관·판매 중지, 메이트 활동 중지) 답변 전 문의를 닫고 고객에게 알린다. 답변이 끝난 문의는 그대로 둔다
alter table public.product_inquiries drop constraint product_inquiries_closed_reason_check;
alter table public.product_inquiries add constraint product_inquiries_closed_reason_check check (closed_reason in ('customer', 'no_answer', 'account', 'stopped'));
create function private.close_inquiries_of_stopped()
returns trigger language plpgsql security definer set search_path = '' as $$
declare q record;
begin
  for q in update public.product_inquiries i set status = 'closed', closed_reason = 'stopped', closed_at = now()
            where i.status = 'waiting' and case when tg_table_name = 'products' then i.product_id = (to_jsonb(new) ->> 'id')::uuid else i.provider_id = (to_jsonb(new) ->> 'user_id')::uuid end
            returning i.customer_id, i.product_title loop
    perform private.notify(q.customer_id, 'inquiry.closed', '상품 판매가 멈춰 문의가 닫혔어요', '"' || left(q.product_title, 40) || '" 다른 메이트에게 물어보세요', '/me/inquiries');
  end loop;
  return null;
end;
$$;
revoke all on function private.close_inquiries_of_stopped() from public, anon, authenticated;
create trigger products_close_inquiries after update of status on public.products
  for each row when (old.status = 'active' and new.status <> 'active') execute function private.close_inquiries_of_stopped();
create trigger provider_profiles_close_inquiries after update of status on public.provider_profiles
  for each row when (old.status = 'approved' and new.status <> 'approved') execute function private.close_inquiries_of_stopped();
