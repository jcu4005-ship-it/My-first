-- 예약 분쟁 접수·처리 + 관리자 예약 조회
-- 신규 테이블 1개 + 신규 함수만 추가한다. 환불·정산 같은 금전 처리는 하지 않는다(정책·법무·세무 검토 전, docs/OPEN_POLICIES.md).
-- 흐름: 예약 당사자(고객·사업자)가 확정된 예약에 대해 신고 → 상대방이 의견 1회 작성 → 운영팀이 검토 중/해결/기각 처리하고 기록을 남김.

create table public.product_disputes (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  opened_by uuid not null references public.profiles (id) on delete restrict,
  opener_role text not null check (opener_role in ('customer', 'provider')),
  category text not null check (category in ('no_show', 'quality', 'price_change', 'communication', 'other')),
  body text not null check (char_length(body) between 10 and 1000),
  counter_statement text check (counter_statement is null or char_length(counter_statement) between 2 and 1000),
  counter_at timestamptz,
  status text not null default 'open' check (status in ('open', 'in_review', 'resolved', 'dismissed')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 1000),
  handled_by uuid references public.profiles (id) on delete restrict,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 같은 사람이 같은 예약으로 진행 중인 신고를 중복해서 열 수 없다
create unique index product_disputes_one_open_per_opener on public.product_disputes (reservation_id, opened_by) where status in ('open', 'in_review');
create index product_disputes_status_idx on public.product_disputes (status, created_at);
create trigger product_disputes_set_updated_at before update on public.product_disputes
  for each row execute function private.set_updated_at();
alter table public.product_disputes enable row level security;
revoke all on public.product_disputes from public, anon, authenticated;

create function private.guard_product_dispute()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.reservation_id, new.opened_by, new.opener_role, new.category, new.body, new.created_at)
     is distinct from (old.reservation_id, old.opened_by, old.opener_role, old.category, old.body, old.created_at) then
    raise exception '접수한 신고 내용은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'open' and new.status in ('in_review', 'resolved', 'dismissed'))
    or (old.status = 'in_review' and new.status in ('resolved', 'dismissed'))) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_product_dispute() from public, anon, authenticated;
create trigger product_disputes_guard before update on public.product_disputes
  for each row execute function private.guard_product_dispute();
create trigger product_disputes_no_delete before delete on public.product_disputes
  for each row execute function private.block_mutation();

-- 1. 당사자: 신고 접수 ------------------------------------------------------------------------------------
create function public.open_reservation_dispute(p_reservation_id uuid, p_category text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  r public.product_reservations;
  v_role text;
  v_other uuid;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_category is null or p_category not in ('no_show', 'quality', 'price_change', 'communication', 'other') then
    raise exception '신고 종류를 골라 주세요' using errcode = '22023';
  end if;
  if char_length(v_body) < 10 or char_length(v_body) > 1000 then
    raise exception '내용은 10자 이상 1000자 이하로 적어 주세요' using errcode = '22023';
  end if;
  select * into r from public.product_reservations where id = p_reservation_id and v_user in (customer_id, provider_id);
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 신고할 수 있어요' using errcode = '22023'; end if;
  v_role := case when v_user = r.customer_id then 'customer' else 'provider' end;
  v_other := case when v_role = 'customer' then r.provider_id else r.customer_id end;
  begin
    insert into public.product_disputes (reservation_id, opened_by, opener_role, category, body)
    values (r.id, v_user, v_role, p_category, v_body) returning id into v_id;
  exception when unique_violation then
    raise exception '이미 접수한 신고가 처리 중이에요' using errcode = '22023';
  end;
  perform private.notify(v_other, 'dispute.opened', '예약에 대한 신고가 접수되었어요',
                         '"' || left(r.product_title, 40) || '" — 의견을 남길 수 있어요.', '/me/disputes');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'dispute.open', 'product_dispute', v_id, jsonb_build_object('reservation_id', r.id, 'category', p_category, 'role', v_role));
  return v_id;
end;
$$;

-- 2. 당사자: 상대방 의견 1회 작성 --------------------------------------------------------------------------
create function public.respond_reservation_dispute(p_dispute_id uuid, p_statement text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_text text := btrim(coalesce(p_statement, ''));
  d public.product_disputes;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_text) < 2 or char_length(v_text) > 1000 then
    raise exception '의견은 2자 이상 1000자 이하로 적어 주세요' using errcode = '22023';
  end if;
  select * into d from public.product_disputes where id = p_dispute_id for update;
  if not found then raise exception '신고를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into r from public.product_reservations where id = d.reservation_id;
  if d.opened_by = v_user or v_user not in (r.customer_id, r.provider_id) then
    raise exception '신고를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if d.status not in ('open', 'in_review') then raise exception '이미 처리가 끝난 신고예요' using errcode = '22023'; end if;
  if d.counter_statement is not null then raise exception '의견은 한 번만 남길 수 있어요' using errcode = '22023'; end if;
  update public.product_disputes set counter_statement = v_text, counter_at = now() where id = d.id;
end;
$$;

-- 3. 당사자: 내 신고 / 상대가 접수한 신고 ----------------------------------------------------------------------
create function public.my_reservation_disputes()
returns table (
  dispute_id uuid, product_title text, event_day date, category text, body text, status text, i_opened boolean,
  counter_statement text, admin_note text, created_at timestamptz, handled_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, r.product_title, r.event_day, d.category, d.body, d.status, d.opened_by = auth.uid(),
         d.counter_statement,
         case when d.status in ('resolved', 'dismissed') then d.admin_note else null end,
         d.created_at, d.handled_at
    from public.product_disputes d
    join public.product_reservations r on r.id = d.reservation_id
   where auth.uid() in (r.customer_id, r.provider_id)
   order by d.created_at desc
   limit 100
$$;

-- 4. 관리자: 신고 목록 / 처리 / 예약 조회 -------------------------------------------------------------------------
create function public.admin_list_reservation_disputes(p_status text default null)
returns table (
  dispute_id uuid, product_title text, event_day date, customer_nickname text, provider_name text,
  opener_role text, category text, body text, counter_statement text, status text, admin_note text,
  created_at timestamptz, handled_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select d.id, r.product_title, r.event_day, c.nickname, pp.display_name, d.opener_role, d.category, d.body,
           d.counter_statement, d.status, d.admin_note, d.created_at, d.handled_at
      from public.product_disputes d
      join public.product_reservations r on r.id = d.reservation_id
      join public.profiles c on c.id = r.customer_id
      join public.provider_profiles pp on pp.user_id = r.provider_id
     where p_status is null or d.status = p_status
     order by (d.status in ('open', 'in_review')) desc, d.created_at
     limit 200;
end;
$$;

create function public.admin_handle_reservation_dispute(p_dispute_id uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  d public.product_disputes;
  r public.product_reservations;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('in_review', 'resolved', 'dismissed') then
    raise exception '처리 상태는 검토 중, 해결, 기각 중 하나여야 해요' using errcode = '22023';
  end if;
  if v_note is null or char_length(v_note) < 2 then raise exception '처리 메모를 입력하세요' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception '메모는 1000자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into d from public.product_disputes where id = p_dispute_id for update;
  if not found then raise exception '신고를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if d.status in ('resolved', 'dismissed') then raise exception '이미 처리가 끝난 신고예요' using errcode = '22023'; end if;
  if d.status = p_status then raise exception '이미 그 상태예요' using errcode = '22023'; end if;
  update public.product_disputes set status = p_status, admin_note = v_note, handled_by = auth.uid(), handled_at = now() where id = d.id;
  select * into r from public.product_reservations where id = d.reservation_id;
  if p_status in ('resolved', 'dismissed') then
    perform private.notify(r.customer_id, 'dispute.closed', '신고 처리가 끝났어요', left(v_note, 100), '/me/disputes');
    perform private.notify(r.provider_id, 'dispute.closed', '신고 처리가 끝났어요', left(v_note, 100), '/me/disputes');
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'dispute.' || p_status, 'product_dispute', d.id,
          jsonb_build_object('status', d.status), jsonb_build_object('status', p_status), v_note);
end;
$$;

-- 관리자 예약 조회 (읽기 전용 운영 화면)
create function public.admin_list_product_reservations(p_status text default null)
returns table (
  reservation_id uuid, product_title text, event_day date, status text, customer_nickname text, provider_name text,
  requested_at timestamptz, responded_at timestamptz, open_disputes bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select r.id, r.product_title, r.event_day, r.status, c.nickname, pp.display_name, r.requested_at, r.responded_at,
           (select count(*) from public.product_disputes d where d.reservation_id = r.id and d.status in ('open', 'in_review'))
      from public.product_reservations r
      join public.profiles c on c.id = r.customer_id
      join public.provider_profiles pp on pp.user_id = r.provider_id
     where p_status is null or r.status = p_status
     order by r.requested_at desc
     limit 200;
end;
$$;

revoke all on function public.open_reservation_dispute(uuid, text, text) from public, anon;
grant execute on function public.open_reservation_dispute(uuid, text, text) to authenticated;
revoke all on function public.respond_reservation_dispute(uuid, text) from public, anon;
grant execute on function public.respond_reservation_dispute(uuid, text) to authenticated;
revoke all on function public.my_reservation_disputes() from public, anon;
grant execute on function public.my_reservation_disputes() to authenticated;
revoke all on function public.admin_list_reservation_disputes(text) from public, anon;
grant execute on function public.admin_list_reservation_disputes(text) to authenticated;
revoke all on function public.admin_handle_reservation_dispute(uuid, text, text) from public, anon;
grant execute on function public.admin_handle_reservation_dispute(uuid, text, text) to authenticated;
revoke all on function public.admin_list_product_reservations(text) from public, anon;
grant execute on function public.admin_list_product_reservations(text) to authenticated;
