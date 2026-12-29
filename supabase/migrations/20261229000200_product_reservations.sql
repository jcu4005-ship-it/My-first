-- 상품 예약 요청 (고객 요청 → 사업자 수락·거절)
-- 신규 테이블 1개 + 신규 함수·트리거만 추가한다. 기존 모임 예약(bookings) 등 기존 객체는 변경하지 않는다.
--
-- 이번 단계는 결제 없이 "요청 → 수락/거절"까지만 다룬다. 확정되지 않은 정책(docs/OPEN_POLICIES.md)에 대한 임시 가정:
--  1) 같은 상품·같은 날짜에 수락(accepted)은 1건만 (예약 단위 정책 A). 다른 정책으로 바꿀 때는 아래 유일 인덱스를 교체한다.
--  2) 확정된 예약의 취소는 아직 지원하지 않는다 (취소·환불 정책 미정). 요청 단계(requested)의 취소만 가능.
--  3) 응답 없는 요청의 자동 만료는 구현하지 않는다 (만료 시간 미정). 지난 날짜의 요청은 수락할 수 없다.

create table public.product_reservations (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  version_id uuid not null references public.product_versions (id) on delete restrict, -- 요청 시점의 공개 버전
  provider_id uuid not null references public.provider_profiles (user_id) on delete restrict,
  customer_id uuid not null references public.profiles (id) on delete restrict,
  event_day date not null,
  status text not null default 'requested' check (status in ('requested', 'accepted', 'declined', 'cancelled')),
  product_title text not null,                      -- 요청 시점 상품명 (이후 상품이 바뀌어도 이력은 그대로)
  starting_price integer,                           -- 요청 시점 시작가 (안내용, 결제 금액이 아님)
  selected_options jsonb not null default '[]'::jsonb, -- [{name, extra_price}] 요청 시점 값
  customer_note text not null default '' check (char_length(customer_note) <= 1000),
  provider_note text not null default '' check (char_length(provider_note) <= 500),
  requested_at timestamptz not null default now(),
  responded_at timestamptz,
  updated_at timestamptz not null default now()
);
-- 같은 상품·같은 날짜의 수락은 1건 (정책 가정 1)
create unique index product_reservations_one_accepted_per_day on public.product_reservations (product_id, event_day) where status = 'accepted';
-- 같은 고객이 같은 상품·날짜로 진행 중인 요청을 중복해서 만들 수 없다
create unique index product_reservations_no_duplicate_open on public.product_reservations (product_id, customer_id, event_day) where status in ('requested', 'accepted');
create index product_reservations_provider_idx on public.product_reservations (provider_id, status, event_day);
create index product_reservations_customer_idx on public.product_reservations (customer_id, requested_at desc);
create index product_reservations_day_idx on public.product_reservations (product_id, event_day, status);
create trigger product_reservations_set_updated_at before update on public.product_reservations
  for each row execute function private.set_updated_at();
alter table public.product_reservations enable row level security;
revoke all on public.product_reservations from public, anon, authenticated;

-- 상태 전이·기본 정보 고정, 삭제 금지 ----------------------------------------------------------
create function private.guard_product_reservation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.product_id, new.version_id, new.provider_id, new.customer_id, new.event_day, new.product_title,
      new.starting_price, new.selected_options, new.customer_note, new.requested_at)
     is distinct from
     (old.product_id, old.version_id, old.provider_id, old.customer_id, old.event_day, old.product_title,
      old.starting_price, old.selected_options, old.customer_note, old.requested_at) then
    raise exception '예약 요청의 기본 정보는 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'requested' and new.status in ('accepted', 'declined', 'cancelled'))
    or (old.status = 'accepted' and new.status = 'cancelled')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_product_reservation() from public, anon, authenticated;
create trigger product_reservations_guard before update on public.product_reservations
  for each row execute function private.guard_product_reservation();
create trigger product_reservations_no_delete before delete on public.product_reservations
  for each row execute function private.block_mutation();

-- 1. 고객: 예약 요청 -----------------------------------------------------------------------------
create function public.customer_request_reservation(p_slug text, p_day date, p_option_names text[] default '{}', p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  v_names text[];
  v_options jsonb;
  p public.products;
  v public.product_versions;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then
    raise exception '이용할 수 없는 계정이에요' using errcode = '42501';
  end if;
  select * into p from public.products where slug = p_slug;
  if not found or not private.product_is_public(p.id) then
    raise exception '예약을 요청할 수 없는 상품이에요' using errcode = 'P0002';
  end if;
  if p.provider_id = v_user then raise exception '내 상품에는 예약을 요청할 수 없어요' using errcode = '22023'; end if;
  if p_day is null or p_day < v_today or p_day > v_today + 365 then
    raise exception '오늘부터 1년 안의 날짜를 골라 주세요' using errcode = '22023';
  end if;
  if not exists (select 1 from public.product_availability where product_id = p.id and day = p_day and state = 'open') then
    raise exception '사업자가 열어 둔 날짜만 요청할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then raise exception '요청 내용은 1000자까지 적을 수 있어요' using errcode = '22023'; end if;
  if (select count(*) from public.product_reservations where customer_id = v_user and status = 'requested') >= 10 then
    raise exception '응답을 기다리는 요청은 최대 10개까지예요' using errcode = '22023';
  end if;

  select * into v from public.product_versions where id = p.published_version_id;
  select coalesce(array_agg(distinct btrim(n)), '{}') into v_names from unnest(coalesce(p_option_names, '{}')) n where n is not null and btrim(n) <> '';
  if cardinality(v_names) > 10 then raise exception '옵션은 최대 10개까지 고를 수 있어요' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'extra_price', o.extra_price) order by o.position), '[]'::jsonb)
    into v_options
    from public.product_version_options o where o.version_id = v.id and o.name = any (v_names);
  if jsonb_array_length(v_options) <> cardinality(v_names) then
    raise exception '고른 옵션이 상품에 없어요. 화면을 새로고침해 주세요' using errcode = '22023';
  end if;

  begin
    insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, starting_price, selected_options, customer_note)
    values (p.id, v.id, p.provider_id, v_user, p_day, v.title, v.starting_price, v_options, v_note)
    returning id into v_id;
  exception when unique_violation then
    raise exception '같은 날짜로 이미 요청했어요' using errcode = '22023';
  end;

  perform private.notify(p.provider_id, 'reservation.requested', '새 예약 요청이 도착했어요',
                         '"' || left(v.title, 40) || '" ' || to_char(p_day, 'YYYY-MM-DD') || ' 요청', '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'reservation.request', 'product_reservation', v_id, jsonb_build_object('product_id', p.id, 'event_day', p_day));
  return v_id;
end;
$$;

-- 2. 사업자: 수락·거절 -----------------------------------------------------------------------------
create function public.provider_respond_reservation(p_id uuid, p_action text, p_note text default '')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  v_to text;
  r public.product_reservations;
  p public.products;
  o record;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'decline') then
    raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;

  select * into r from public.product_reservations where id = p_id and provider_id = v_user;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  -- 상품 단위로 직렬화: 같은 날짜의 동시 수락이 겹치지 않게 한다
  select * into p from public.products where id = r.product_id for update;
  select * into r from public.product_reservations where id = p_id for update;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;

  if p_action = 'accept' then
    if p.status <> 'active' then raise exception '판매가 중지되었거나 보관한 상품은 수락할 수 없어요' using errcode = '22023'; end if;
    if r.event_day < v_today then raise exception '지난 날짜의 요청은 수락할 수 없어요' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_availability where product_id = r.product_id and day = r.event_day and state = 'open') then
      raise exception '이 날짜는 더 이상 열려 있지 않아요. 날짜를 다시 열고 수락해 주세요' using errcode = '22023';
    end if;
    begin
      update public.product_reservations set status = 'accepted', provider_note = v_note, responded_at = now() where id = r.id;
    exception when unique_violation then
      raise exception '이미 예약이 확정된 날짜예요' using errcode = '22023';
    end;
    update public.product_availability set state = 'closed' where product_id = r.product_id and day = r.event_day;
    -- 같은 날짜의 다른 대기 요청은 자동 거절
    for o in
      select id, customer_id from public.product_reservations
       where product_id = r.product_id and event_day = r.event_day and status = 'requested' and id <> r.id
       order by requested_at for update
    loop
      update public.product_reservations set status = 'declined', provider_note = '같은 날 다른 예약이 확정되었어요', responded_at = now() where id = o.id;
      perform private.notify(o.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                             '"' || left(r.product_title, 40) || '" — 같은 날 다른 예약이 확정되었어요.', '/me/reservations');
    end loop;
    v_to := 'accepted';
    perform private.notify(r.customer_id, 'reservation.accepted', '예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
  else
    update public.product_reservations set status = 'declined', provider_note = v_note, responded_at = now() where id = r.id;
    v_to := 'declined';
    perform private.notify(r.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                           '"' || left(r.product_title, 40) || '"' || case when v_note <> '' then ' — ' || left(v_note, 100) else '' end, '/me/reservations');
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.' || p_action, 'product_reservation', r.id,
          jsonb_build_object('status', 'requested'), jsonb_build_object('status', v_to, 'event_day', r.event_day));
  return v_to;
end;
$$;

-- 3. 고객: 요청 취소 (응답 전만) ------------------------------------------------------------------------
create function public.customer_cancel_reservation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user for update;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status = 'accepted' then
    raise exception '확정된 예약의 취소는 아직 지원하지 않아요. 사업자에게 직접 문의해 주세요' using errcode = '22023';
  end if;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', responded_at = now() where id = r.id;
  perform private.notify(r.provider_id, 'reservation.cancelled', '예약 요청이 취소되었어요',
                         '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.cancel', 'product_reservation', r.id, jsonb_build_object('status', 'requested'), jsonb_build_object('status', 'cancelled'));
end;
$$;

-- 4. 조회: 고객 내역 / 사업자 받은 요청 --------------------------------------------------------------------
create function public.my_reservations()
returns table (
  id uuid, product_slug text, product_title text, provider_name text, event_day date, status text,
  selected_options jsonb, starting_price integer, customer_note text, provider_note text,
  requested_at timestamptz, responded_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, p.slug, r.product_title, pp.display_name, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at
    from public.product_reservations r
    join public.products p on p.id = r.product_id
    join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.customer_id = auth.uid()
   order by (r.status = 'requested') desc, r.event_day desc, r.requested_at desc
   limit 100
$$;

create function public.provider_reservations(p_status text default null)
returns table (
  id uuid, product_id uuid, product_title text, customer_nickname text, event_day date, status text,
  selected_options jsonb, starting_price integer, customer_note text, provider_note text,
  requested_at timestamptz, responded_at timestamptz, is_past boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.product_id, r.product_title, c.nickname, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at,
         r.event_day < (now() at time zone 'Asia/Seoul')::date
    from public.product_reservations r
    join public.profiles c on c.id = r.customer_id
   where r.provider_id = auth.uid() and (p_status is null or r.status = p_status)
   order by (r.status = 'requested') desc, r.event_day, r.requested_at
   limit 200
$$;

-- 5. 탈퇴 정리: 고객이 탈퇴하면 대기 요청은 취소, 사업자가 탈퇴하면 대기 요청은 거절 (확정된 예약은 그대로 둠) ----------
create function private.on_member_withdrawn_reservations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.product_reservations set status = 'cancelled', responded_at = now()
     where customer_id = new.id and status = 'requested';
    update public.product_reservations set status = 'declined', provider_note = '사업자가 탈퇴했어요', responded_at = now()
     where provider_id = new.id and status = 'requested';
  end if;
  return new;
end;
$$;
revoke all on function private.on_member_withdrawn_reservations() from public, anon, authenticated;
create trigger profiles_on_withdrawn_reservations after update of status on public.profiles
  for each row execute function private.on_member_withdrawn_reservations();

revoke all on function public.customer_request_reservation(text, date, text[], text) from public, anon;
grant execute on function public.customer_request_reservation(text, date, text[], text) to authenticated;
revoke all on function public.provider_respond_reservation(uuid, text, text) from public, anon;
grant execute on function public.provider_respond_reservation(uuid, text, text) to authenticated;
revoke all on function public.customer_cancel_reservation(uuid) from public, anon;
grant execute on function public.customer_cancel_reservation(uuid) to authenticated;
revoke all on function public.my_reservations() from public, anon;
grant execute on function public.my_reservations() to authenticated;
revoke all on function public.provider_reservations(text) from public, anon;
grant execute on function public.provider_reservations(text) to authenticated;
