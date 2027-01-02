-- 예약 전 상품 문의: 질문 하나에 답변 하나 (D-074)
-- 행사 구성의 참여 가능 문의(event_plan_invites), 예약 대화(reservation_messages)와는 별개의 표다. 상품 화면에 공개하지 않는다
create table public.product_inquiries (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  provider_id uuid not null references public.profiles (id) on delete cascade,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  product_title text not null,
  question text not null check (char_length(question) between 5 and 500),
  answer text check (char_length(answer) between 2 and 1000),
  status text not null default 'waiting' check (status in ('waiting', 'answered', 'closed')),
  closed_reason text check (closed_reason in ('customer', 'no_answer', 'account')),
  reservation_id uuid references public.product_reservations (id) on delete set null, -- 문의 뒤 이어진 예약
  asked_at timestamptz not null default now(),
  answered_at timestamptz,
  closed_at timestamptz,
  reported_by uuid references public.profiles (id) on delete set null,
  reported_at timestamptz,
  report_reason text check (char_length(report_reason) between 5 and 200),
  report_note text check (char_length(report_note) between 2 and 500), -- 운영팀 확인 메모
  report_handled_at timestamptz,
  check ((status = 'answered') = (answer is not null))
);
create unique index product_inquiries_one_waiting on public.product_inquiries (product_id, customer_id) where status = 'waiting';
create index product_inquiries_customer on public.product_inquiries (customer_id, asked_at desc);
create index product_inquiries_provider on public.product_inquiries (provider_id, status, asked_at desc);
create index product_inquiries_waiting on public.product_inquiries (asked_at) where status = 'waiting';
create index product_inquiries_reported on public.product_inquiries (reported_at) where reported_at is not null;
alter table public.product_inquiries enable row level security;
revoke all on public.product_inquiries from public, anon, authenticated;

-- 연락처나 링크를 적어 밖으로 데려가는 글을 막는다
create function private.has_contact(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select p_text ~ '(\+?82[-. ]?|0)1[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}' or p_text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
      or p_text ~* '(https?://|www\.|open\.kakao|오픈 ?채팅)'
$$;
revoke all on function private.has_contact(text) from public, anon, authenticated;

create function public.ask_product_inquiry(p_slug text, p_question text)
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
  if private.has_contact(v_text) then raise exception '연락처나 링크는 적을 수 없어요. 예약이 확정되면 연락처를 주고받을 수 있어요' using errcode = '22023'; end if;
  select * into p from public.products where slug = p_slug;
  if not found or not private.product_is_public(p.id) then raise exception '문의할 수 없는 상품이에요' using errcode = 'P0002'; end if;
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

create function public.answer_product_inquiry(p_id uuid, p_answer text)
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
  if private.has_contact(v_text) then raise exception '연락처나 링크는 적을 수 없어요. 예약이 확정되면 연락처를 주고받을 수 있어요' using errcode = '22023'; end if;
  update public.product_inquiries set answer = v_text, status = 'answered', answered_at = now() where id = q.id;
  perform private.notify(q.customer_id, 'inquiry.answered', '상품 문의에 답변이 도착했어요', '"' || left(q.product_title, 40) || '"', '/me/inquiries');
end;
$$;

create function public.close_my_inquiry(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.product_inquiries set status = 'closed', closed_reason = 'customer', closed_at = now()
   where id = p_id and customer_id = auth.uid() and status = 'waiting';
  if not found then raise exception '이미 답변이 왔거나 닫힌 문의예요' using errcode = '22023'; end if;
end;
$$;

create function public.my_inquiries()
returns table (id uuid, product_slug text, product_public boolean, product_title text, provider_name text, question text, answer text, status text, closed_reason text, has_reservation boolean, asked_at timestamptz, answered_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select q.id, p.slug, private.product_is_public(p.id), q.product_title, pp.display_name, q.question, q.answer, q.status, q.closed_reason, q.reservation_id is not null, q.asked_at, q.answered_at
    from public.product_inquiries q join public.products p on p.id = q.product_id join public.provider_profiles pp on pp.user_id = q.provider_id
   where q.customer_id = auth.uid() order by q.asked_at desc limit 100
$$;

create function public.provider_inquiries()
returns table (id uuid, product_title text, customer_nickname text, question text, answer text, status text, closed_reason text, has_reservation boolean, reported boolean, asked_at timestamptz, answered_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select q.id, q.product_title, c.nickname, q.question, q.answer, q.status, q.closed_reason, q.reservation_id is not null, q.reported_at is not null, q.asked_at, q.answered_at
    from public.product_inquiries q join public.profiles c on c.id = q.customer_id
   where q.provider_id = auth.uid() order by (q.status = 'waiting') desc, case when q.status = 'waiting' then q.asked_at end, q.asked_at desc limit 200
$$;

-- 광고나 욕설 신고 (메이트가 받은 질문, 고객이 받은 답변). 한 문의에 한 번
create function public.report_product_inquiry(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if char_length(v_reason) not between 5 and 200 then raise exception '신고 사유를 5자 이상 200자 이하로 적어 주세요' using errcode = '22023'; end if;
  update public.product_inquiries set reported_by = auth.uid(), reported_at = now(), report_reason = v_reason
   where id = p_id and reported_at is null and (provider_id = auth.uid() or (customer_id = auth.uid() and answer is not null));
  if not found then raise exception '이미 신고했거나 신고할 수 없는 문의예요' using errcode = '22023'; end if;
  perform private.notify_admins('admin.inquiry_reported', '상품 문의 신고가 들어왔어요', '운영 화면에서 확인해 주세요', '/admin/inquiries');
end;
$$;

-- 관리자: 신고된 문의만 내용을 본다. 나머지 문의는 볼 수 없다
create function public.admin_reported_inquiries()
returns table (id uuid, product_title text, customer_nickname text, provider_name text, question text, answer text, reported_by_role text, report_reason text, reported_at timestamptz, report_note text, report_handled_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select q.id, q.product_title, c.nickname, pp.display_name, q.question, q.answer, case when q.reported_by = q.provider_id then 'provider' else 'customer' end,
      q.report_reason, q.reported_at, q.report_note, q.report_handled_at
    from public.product_inquiries q join public.profiles c on c.id = q.customer_id join public.provider_profiles pp on pp.user_id = q.provider_id
   where q.reported_at is not null order by (q.report_handled_at is null) desc, q.reported_at desc limit 200;
end;
$$;

create function public.admin_handle_inquiry_report(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_note text := btrim(coalesce(p_note, ''));
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_note) not between 2 and 500 then raise exception '확인 메모를 2자 이상 500자 이하로 적어 주세요' using errcode = '22023'; end if;
  update public.product_inquiries set report_note = v_note, report_handled_at = now() where id = p_id and reported_at is not null and report_handled_at is null;
  if not found then raise exception '이미 확인한 신고예요' using errcode = '22023'; end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, reason) values (auth.uid(), 'admin', 'inquiry.report_handle', 'product_inquiry', p_id, v_note);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['ask_product_inquiry(text, text)', 'answer_product_inquiry(uuid, text)', 'close_my_inquiry(uuid)', 'my_inquiries()', 'provider_inquiries()',
                           'report_product_inquiry(uuid, text)', 'admin_reported_inquiries()', 'admin_handle_inquiry_report(uuid, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end;
$$;

-- 문의한 상품을 예약하면 이어 준다. 문의 기록 때문에 예약이 실패하면 안 된다
create function private.link_inquiry_reservation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.product_inquiries set reservation_id = new.id
   where id = (select q.id from public.product_inquiries q where q.product_id = new.product_id and q.customer_id = new.customer_id and q.status <> 'closed' order by q.asked_at desc limit 1)
     and reservation_id is null;
  return null;
exception when others then
  raise warning 'inquiry link failed: %', sqlstate;
  return null;
end;
$$;
revoke all on function private.link_inquiry_reservation() from public, anon, authenticated;
create trigger product_reservations_link_inquiry after insert on public.product_reservations
  for each row execute function private.link_inquiry_reservation();

-- 탈퇴하거나 정지된 회원의 답변 전 문의는 닫는다
create function private.close_inquiries_of_inactive()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.product_inquiries set status = 'closed', closed_reason = 'account', closed_at = now() where status = 'waiting' and new.id in (customer_id, provider_id);
  return null;
end;
$$;
revoke all on function private.close_inquiries_of_inactive() from public, anon, authenticated;
create trigger profiles_close_inquiries after update of status on public.profiles
  for each row when (new.status <> 'active' and old.status is distinct from new.status) execute function private.close_inquiries_of_inactive();

-- 14일 동안 답이 없으면 닫고 알린다
create function private.close_stale_inquiries()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  q record;
  n integer := 0;
begin
  for q in update public.product_inquiries set status = 'closed', closed_reason = 'no_answer', closed_at = now()
            where status = 'waiting' and asked_at < now() - interval '14 days' returning customer_id, product_title loop
    perform private.notify(q.customer_id, 'inquiry.closed', '답변이 없어 문의가 닫혔어요', '"' || left(q.product_title, 40) || '" 다른 메이트에게도 물어보세요', '/me/inquiries');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function private.close_stale_inquiries() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('roundi-close-stale-inquiries', '40 0 * * *', 'select private.close_stale_inquiries()');
  end if;
end;
$$;
