-- 0단계(M1): 메이트 단위 중복 예약 방지 (D-043, D-044)
-- 전에는 "상품"마다 하루 1건만 막아서, 한 메이트가 상품을 두 개 올리면 같은 날 두 건이 확정될 수 있었다.
--  · 확정(accepted)만 자리를 차지한다. 신청(requested)은 자리를 차지하지 않는다.
--  · 메이트마다 하루 예약 가능 수(기본 1건). 팀 상품은 참여 중인 구성원의 자리도 함께 차지한다.
--  · 확정 직전에 (메이트, 날짜) 잠금을 잡고 세므로 동시에 눌러도 한도를 넘지 않는다. 검사는 트리거라 어떤 경로로도 우회할 수 없다.
--  · product_availability 는 이제 메이트가 정한 뜻만 담는다. 자리가 찼는지는 확정 예약 수로 계산한다.
-- 표·예약 데이터 삭제 없음. 이미 겹친 예약이 있어도 취소하지 않고 관리자 점검 목록에 보인다.

alter table public.provider_profiles
  add column daily_capacity integer not null default 1 constraint provider_profiles_daily_capacity_check check (daily_capacity between 1 and 50);
comment on column public.provider_profiles.daily_capacity is '하루에 확정할 수 있는 예약 수 (기본 1)';

create index product_reservations_provider_day_accepted on public.product_reservations (provider_id, event_day) where status = 'accepted';
create index product_reservations_product_day_accepted on public.product_reservations (product_id, event_day) where status = 'accepted';
create index if not exists product_team_members_member_accepted on public.product_team_members (member_id) where status = 'accepted';

-- 이 상품의 예약을 실제로 수행하는 사람: 상품 주인 + 수락한 팀 구성원
create function private.product_participants(p_product uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select provider_id from public.products where id = p_product
  union
  select member_id from public.product_team_members where product_id = p_product and status = 'accepted'
$$;

create function private.mate_day_load(p_user uuid, p_day date, p_exclude uuid default null)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.product_reservations r
   where r.status = 'accepted' and r.event_day = p_day and r.id is distinct from p_exclude
     and (r.provider_id = p_user
          or r.product_id in (select t.product_id from public.product_team_members t where t.member_id = p_user and t.status = 'accepted'))
$$;

create function private.mate_day_full(p_user uuid, p_day date, p_exclude uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.mate_day_load(p_user, p_day, p_exclude) >= coalesce((select daily_capacity from public.provider_profiles where user_id = p_user), 1)
$$;

create function private.product_day_full(p_product uuid, p_day date, p_exclude uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.product_participants(p_product) u where private.mate_day_full(u, p_day, p_exclude))
$$;

-- 고객이 신청할 수 있는 날: 메이트가 열어 두었고 자리가 남은 날
create function private.product_day_open(p_product uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.product_availability where product_id = p_product and day = p_day and state = 'open')
     and not private.product_day_full(p_product, p_day)
$$;

-- (메이트, 날짜) 잠금. 항상 같은 순서로 잡아 서로 기다리는 일이 없게 한다. 거래가 끝나면 저절로 풀린다
create function private.lock_product_day(p_product uuid, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  for v_user in select u from private.product_participants(p_product) u order by u loop
    perform pg_advisory_xact_lock(hashtextextended('mate_day:' || v_user::text || ':' || p_day::text, 0));
  end loop;
end;
$$;

create function private.guard_mate_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'accepted' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'accepted' and old.event_day = new.event_day and old.product_id = new.product_id then return new; end if;
  perform private.lock_product_day(new.product_id, new.event_day);
  if private.product_day_full(new.product_id, new.event_day, new.id) then
    raise exception '이 날짜는 하루 예약 가능 수가 모두 찼어요' using errcode = '23505'; -- 기존 함수들이 "이미 예약이 확정된 날짜"로 안내한다
  end if;
  return new;
end;
$$;
create trigger product_reservations_capacity before insert or update on public.product_reservations
  for each row execute function private.guard_mate_capacity();

-- 팀 초대를 수락할 때: 이미 확정된 그 상품의 일정이 내 일정과 겹치면 막는다
create function private.guard_team_join_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
  v_new integer;
begin
  if new.status <> 'accepted' or (tg_op = 'UPDATE' and old.status = 'accepted') then return new; end if;
  perform 1 from public.products where id = new.product_id for update;
  for v_day, v_new in
    select event_day, count(*) from public.product_reservations
     where product_id = new.product_id and status = 'accepted' and event_day >= (now() at time zone 'Asia/Seoul')::date
     group by event_day order by event_day
  loop
    perform pg_advisory_xact_lock(hashtextextended('mate_day:' || new.member_id::text || ':' || v_day::text, 0));
    if private.mate_day_load(new.member_id, v_day) + v_new
       > coalesce((select daily_capacity from public.provider_profiles where user_id = new.member_id), 1) then
      raise exception '이미 확정된 일정과 겹쳐서 수락할 수 없어요 (%)', to_char(v_day, 'YYYY-MM-DD') using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$$;
create trigger product_team_members_capacity before insert or update on public.product_team_members
  for each row execute function private.guard_team_join_capacity();

-- 상품 단위 1건 제한은 메이트 단위 한도로 바뀐다 (여러 팀을 운영하는 메이트는 같은 상품도 하루 여러 건 가능)
drop index public.product_reservations_one_accepted_per_day;

-- 전에는 확정될 때 시스템이 날짜를 닫았다. 이제 자리 수로 계산하므로, 확정 예약 때문에 닫힌 앞으로의 날짜만 "열림"으로 되돌린다
update public.product_availability a set state = 'open'
 where a.state = 'closed' and a.day >= (now() at time zone 'Asia/Seoul')::date
   and exists (select 1 from public.product_reservations r where r.product_id = a.product_id and r.event_day = a.day and r.status = 'accepted');

-- ── 기존 함수: 예약 규칙 부분만 교체 ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.confirm_reservation(p_id uuid, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := p_note;
  r public.product_reservations;
  p public.products;
  o record;
begin
  select * into r from public.product_reservations where id = p_id;
  select * into p from public.products where id = r.product_id;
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
    -- 자리가 다 찬 메이트의 같은 날 대기 요청은 (다른 상품이라도) 자동 거절
    for o in
      select id, customer_id from public.product_reservations
       where event_day = r.event_day and status = 'requested' and id <> r.id
         and private.product_day_full(product_id, event_day)
       order by requested_at for update
    loop
      update public.product_reservations set status = 'declined', provider_note = '같은 날 다른 예약이 확정되었어요', responded_at = now() where id = o.id;
      perform private.notify(o.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                             '"' || left(r.product_title, 40) || '" — 같은 날 다른 예약이 확정되었어요.', '/me/reservations');
    end loop;
    perform private.notify(r.customer_id, 'reservation.accepted', '예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
    -- 팀 상품이면 수락한 구성원에게도 일정을 알린다
    perform private.notify(t.member_id, 'team.reservation', '팀 상품 예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/team')
       from public.product_team_members t where t.product_id = r.product_id and t.status = 'accepted';
end;
$function$;
CREATE OR REPLACE FUNCTION public.provider_respond_reservation(p_id uuid, p_action text, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  v_to text;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'decline') then
    raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;

  select * into r from public.product_reservations where id = p_id and provider_id = v_user;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform private.lock_product_day(r.product_id, r.event_day); -- 같은 메이트의 다른 상품과도 순서를 세운다
  -- 상품 단위로 직렬화: 같은 날짜의 동시 수락이 겹치지 않게 한다
  perform 1 from public.products where id = r.product_id for update;
  select * into r from public.product_reservations where id = p_id for update;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;

  if p_action = 'accept' then
    perform private.confirm_reservation(r.id, v_note);
    v_to := 'accepted';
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
$function$;
CREATE OR REPLACE FUNCTION public.customer_test_pay_reservation(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_amount bigint;
  v_payment uuid;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not public.test_payments_enabled() then
    raise exception '아직 결제를 받을 수 없어요. 전문가가 예약을 수락하면 확정돼요' using errcode = '22023';
  end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform private.lock_product_day(r.product_id, r.event_day);
  perform 1 from public.products where id = r.product_id for update; -- 같은 날짜 동시 결제가 겹치지 않게 상품 단위로 순서를 세운다
  select * into r from public.product_reservations where id = p_id for update;
  if r.status not in ('requested', 'accepted') then raise exception '결제할 수 없는 예약이에요' using errcode = '22023'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 예약은 결제할 수 없어요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_payments where reservation_id = r.id) then raise exception '이미 결제한 예약이에요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_quotes where reservation_id = r.id and status = 'proposed') then
    raise exception '전문가가 제안한 금액에 먼저 답해 주세요' using errcode = '22023';
  end if;
  v_amount := private.reservation_amount(r.id);
  if v_amount is null or v_amount < 1 or v_amount > 1000000000 then raise exception '결제 금액이 정해지지 않았어요' using errcode = '22023'; end if;
  if r.status = 'requested' then perform private.confirm_reservation(r.id, ''); end if;
  insert into public.reservation_payments (reservation_id, amount) values (r.id, v_amount) returning id into v_payment;
  insert into public.reservation_payment_events (payment_id, event, amount, actor_id, note) values (v_payment, 'approved', v_amount, v_user, '테스트 결제');
  perform private.notify(r.provider_id, 'payment.approved', '[테스트] 결제된 예약이 있어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'payment.test_approve', 'product_reservation', r.id, jsonb_build_object('amount', v_amount));
  return v_payment;
end;
$function$;
CREATE OR REPLACE FUNCTION public.customer_request_reservation(p_slug text, p_day date, p_option_names text[] DEFAULT '{}'::text[], p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not private.product_day_open(p.id, p_day) then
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
$function$;
CREATE OR REPLACE FUNCTION public.customer_request_reservation_change(p_reservation_id uuid, p_kind text, p_new_day date DEFAULT NULL::date, p_reason text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('cancel', 'reschedule') then raise exception '취소 또는 날짜 변경만 요청할 수 있어요' using errcode = '22023'; end if;
  if char_length(v_reason) > 500 then raise exception '사유는 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and customer_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 취소·변경을 요청할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소·변경할 수 없어요' using errcode = '22023'; end if;
  if p_kind = 'reschedule' then
    if p_new_day is null or p_new_day <= v_today or p_new_day > v_today + 365 then raise exception '변경할 날짜를 오늘 이후 1년 안에서 골라 주세요' using errcode = '22023'; end if;
    if p_new_day = r.event_day then raise exception '지금과 같은 날짜예요' using errcode = '22023'; end if;
    if not private.product_day_open(r.product_id, p_new_day) then
      raise exception '그 날짜는 예약을 받지 않아요' using errcode = '22023';
    end if;
  end if;
  begin
    insert into public.reservation_change_requests (reservation_id, requested_by, kind, new_day, reason)
    values (r.id, v_user, p_kind, case when p_kind = 'reschedule' then p_new_day end, nullif(v_reason, '')) returning id into v_id;
  exception when unique_violation then
    raise exception '이미 처리 중인 요청이 있어요' using errcode = '22023';
  end;
  perform private.notify(r.provider_id, 'reservation.change_requested',
    case p_kind when 'cancel' then '예약 취소 요청이 왔어요' else '예약 날짜 변경 요청이 왔어요' end,
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'reservation.change_request', 'product_reservation', r.id,
          jsonb_build_object('kind', p_kind, 'new_day', p_new_day));
  return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.provider_respond_reservation_change(p_request_id uuid, p_action text, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  c public.reservation_change_requests;
  r public.product_reservations;
  p public.products;
  v_to text;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('approve', 'reject') then raise exception '승인 또는 거절만 할 수 있어요' using errcode = '22023'; end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  select c0.* into c from public.reservation_change_requests c0
    join public.product_reservations r0 on r0.id = c0.reservation_id
   where c0.id = p_request_id and r0.provider_id = v_user;
  if not found then raise exception '요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into r from public.product_reservations where id = c.reservation_id;
  if p_action = 'approve' and c.kind = 'reschedule' then perform private.lock_product_day(r.product_id, c.new_day); end if;
  select * into p from public.products where id = r.product_id for update;
  select * into c from public.reservation_change_requests where id = c.id for update;
  select * into r from public.product_reservations where id = r.id for update;
  if c.status <> 'pending' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;

  if p_action = 'reject' then
    update public.reservation_change_requests set status = 'rejected', response_note = nullif(v_note, ''), responded_at = now() where id = c.id;
    v_to := 'rejected';
  else
    if r.status <> 'accepted' then raise exception '확정 상태가 아닌 예약이에요' using errcode = '22023'; end if;
    if c.kind = 'cancel' then
      update public.product_reservations set status = 'cancelled', provider_note = coalesce(nullif(v_note, ''), provider_note), responded_at = now() where id = r.id;
      -- 날짜를 다시 열어 다른 고객이 요청할 수 있게 한다 (지난 날짜는 그대로)
      if r.event_day >= v_today then
        insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
        on conflict (product_id, day) do nothing;
      end if;
    else
      if r.event_day < v_today or c.new_day <= v_today then raise exception '지난 날짜는 바꿀 수 없어요' using errcode = '22023'; end if;
      if p.status <> 'active' then raise exception '판매가 중지된 상품은 날짜를 바꿀 수 없어요' using errcode = '22023'; end if;
      if not exists (select 1 from public.product_availability where product_id = r.product_id and day = c.new_day and state = 'open') then
        raise exception '변경하려는 날짜가 열려 있지 않아요. 날짜를 열고 승인해 주세요' using errcode = '22023';
      end if;
      perform set_config('app.reservation_reschedule', 'on', true);
      begin
        update public.product_reservations set event_day = c.new_day where id = r.id;
      exception when unique_violation then
        perform set_config('app.reservation_reschedule', 'off', true);
        raise exception '변경하려는 날짜에 이미 확정된 예약이 있어요' using errcode = '22023';
      end;
      perform set_config('app.reservation_reschedule', 'off', true);
      if r.event_day >= v_today then
        insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
        on conflict (product_id, day) do nothing;
      end if;
    end if;
    update public.reservation_change_requests set status = 'approved', response_note = nullif(v_note, ''), responded_at = now() where id = c.id;
    v_to := 'approved';
  end if;

  perform private.notify(c.requested_by, 'reservation.change_' || v_to,
    case when v_to = 'approved' then '요청이 승인되었어요' else '요청이 거절되었어요' end,
    '"' || left(r.product_title, 40) || '"' || case when v_note <> '' then ' — ' || left(v_note, 100) else '' end, '/me/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.change_' || v_to, 'product_reservation', r.id,
          jsonb_build_object('kind', c.kind, 'event_day', r.event_day), jsonb_build_object('status', v_to, 'new_day', c.new_day));
  return v_to;
end;
$function$;
CREATE OR REPLACE FUNCTION public.provider_cancel_reservation(p_reservation_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then raise exception '취소 사유를 5자 이상 500자 이하로 적어 주세요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and provider_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 취소할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소할 수 없어요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', provider_note = v_reason, responded_at = now() where id = r.id;
  -- 처리 중이던 변경 요청·금액 제안은 정리
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
  on conflict (product_id, day) do nothing;
  perform private.notify(r.customer_id, 'reservation.provider_cancelled', '사업자가 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  perform private.notify_admins('admin.provider_cancelled', '사업자가 확정 예약을 취소했어요', left(r.product_title, 60), '/admin/reservations?status=cancelled');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (v_user, 'member', 'reservation.provider_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_cancel_reservation(p_reservation_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then raise exception '취소 사유를 5자 이상 500자 이하로 적어 주세요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 취소할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소할 수 없어요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', provider_note = '운영팀 취소: ' || left(v_reason, 460), responded_at = now() where id = r.id;
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
  on conflict (product_id, day) do nothing;
  perform private.notify(r.customer_id, 'reservation.admin_cancelled', '운영팀이 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  perform private.notify(r.provider_id, 'reservation.admin_cancelled', '운영팀이 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'reservation.admin_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$function$;
CREATE OR REPLACE FUNCTION private.on_member_withdrawn_reservations()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r record;
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.product_reservations set status = 'cancelled', responded_at = now()
     where customer_id = new.id and status = 'requested';
    update public.product_reservations set status = 'declined', provider_note = '사업자가 탈퇴했어요', responded_at = now()
     where provider_id = new.id and status = 'requested';
    -- 앞으로 있을 확정 예약: 취소하고 상대방에게 알린다
    for r in
      select id, product_id, customer_id, provider_id, product_title, event_day from public.product_reservations
       where status = 'accepted' and event_day >= v_today and (customer_id = new.id or provider_id = new.id)
       order by event_day
       for update
    loop
      update public.product_reservations
         set status = 'cancelled', responded_at = now(),
             provider_note = case when r.provider_id = new.id then '사업자가 탈퇴해 예약이 취소되었어요' else provider_note end
       where id = r.id;
      update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
      update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
      insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
      on conflict (product_id, day) do nothing;
      if r.customer_id = new.id then
        perform private.notify(r.provider_id, 'reservation.cancelled_by_withdrawal', '고객이 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
      else
        perform private.notify(r.customer_id, 'reservation.cancelled_by_withdrawal', '사업자가 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
      end if;
    end loop;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.public_product_open_days(p_slug text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS TABLE(day date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select a.day
    from public.products p
    join public.product_availability a on a.product_id = p.id and a.state = 'open'
   where p.slug = p_slug and private.product_is_public(p.id) and not private.product_day_full(p.id, a.day)
     and a.day >= greatest(coalesce(p_from, (now() at time zone 'Asia/Seoul')::date), (now() at time zone 'Asia/Seoul')::date)
     and a.day <= least(coalesce(p_to, (now() at time zone 'Asia/Seoul')::date + 365), (now() at time zone 'Asia/Seoul')::date + 365)
   order by a.day
   limit 400
$function$;
CREATE OR REPLACE FUNCTION public.public_list_products_open_on(p_day date, p_category text DEFAULT NULL::text, p_limit integer DEFAULT 30)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, starting_price integer, cover_path text, provider_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.starting_price, ph.storage_path, pp.display_name
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p_day is not null
     and p_day >= (now() at time zone 'Asia/Seoul')::date
     and p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and private.product_day_open(p.id, p_day)
     and (p_category is null or p.category_slug = p_category)
   order by p.category_slug, v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 50)
$function$;
CREATE OR REPLACE FUNCTION private.plan_candidates(p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
 RETURNS TABLE(product_id uuid, provider_id uuid, slug text, covers text[], version_id uuid, starting_price integer, style_hits integer, review_count bigint, rating_avg numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select z.product_id, z.provider_id, z.slug, z.covers, z.version_id, z.starting_price, z.style_hits, z.cnt, z.avg from (
    select x.*, row_number() over (partition by x.category_slug order by x.style_hits desc, x.avg desc nulls last, x.starting_price, x.product_id) as rn from (
      select p.id as product_id, p.provider_id, p.slug, p.category_slug, private.product_covers(p.id) as covers, v.id as version_id, v.starting_price, rv.cnt, rv.avg,
             (select count(*)::integer from unnest(coalesce(p_styles, '{}')) s
               where char_length(btrim(s)) >= 2
                 and (exists (select 1 from unnest(pp.style_tags) t where t ilike '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%')
                      or (v.title || ' ' || v.summary || ' ' || v.description || ' ' || pp.headline || ' ' || pp.bio)
                         ilike '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%')) as style_hits
        from public.products p
        join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
        join public.provider_profiles pp on pp.user_id = p.provider_id
        left join lateral (select count(*) as cnt, round(avg(r.rating), 1) as avg from public.product_reviews r where r.product_id = p.id and not r.is_hidden) rv on true
       where p.status = 'active' and private.provider_is_listable(p.provider_id)
         and p.category_slug = any (p_categories)
         and (p_region = any (v.regions) or '전국' = any (v.regions))
         and (v.event_type_slug is null or v.event_type_slug = p_event_type)
         and v.starting_price is not null
         and p_day >= (now() at time zone 'Asia/Seoul')::date
         and private.product_day_open(p.id, p_day)
    ) x where x.covers <@ p_categories
  ) z where z.rn <= 12
$function$;
CREATE OR REPLACE FUNCTION public.public_search_products(p_query text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0, p_min_price integer DEFAULT NULL::integer, p_max_price integer DEFAULT NULL::integer, p_day date DEFAULT NULL::date, p_min_rating numeric DEFAULT NULL::numeric)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, event_type_slug text, event_type_name text, regions text[], starting_price integer, cover_path text, provider_slug text, provider_name text, published_at timestamp with time zone, price_type text, review_count integer, rating_avg numeric, booking_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.event_type_slug, et.name, v.regions,
         v.starting_price, ph.storage_path, pp.slug, pp.display_name, v.reviewed_at, v.price_type, rv.cnt::integer, rv.avg, bk.cnt::integer
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
    left join lateral (select count(*) as cnt, round(avg(r.rating), 1) as avg from public.product_reviews r
                        where r.product_id = p.id and not r.is_hidden) rv on true
    left join lateral (select count(*) as cnt from public.product_reservations b
                        where b.product_id = p.id and b.status = 'accepted') bk on true
   where p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and (p_category is null or p.category_slug = p_category)
     and (p_event_type is null or v.event_type_slug = p_event_type)
     and (p_region is null or p_region = any (v.regions) or '전국' = any (v.regions))
     and (p_min_price is null or v.starting_price >= p_min_price)
     and (p_max_price is null or v.starting_price <= p_max_price)
     and (p_min_rating is null or rv.avg >= p_min_rating)
     and (p_day is null or (p_day >= (now() at time zone 'Asia/Seoul')::date and private.product_day_open(p.id, p_day)))
     and (nullif(btrim(p_query), '') is null
          or v.title ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or v.summary ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or pp.display_name ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%')
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            case when p_sort = 'rating' then rv.avg end desc nulls last,
            case when p_sort = 'popular' then bk.cnt end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$function$;
CREATE OR REPLACE FUNCTION public.my_event_plans(p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'event_type_name', t.name, 'event_type_slug', e.event_type_slug, 'event_day', e.event_day, 'region', e.region, 'venue', e.venue, 'budget', e.budget,
      'styles', to_jsonb(e.styles), 'note', e.note, 'status', e.status, 'created_at', e.created_at, 'category_slugs', to_jsonb(e.categories),
      'categories', (select jsonb_agg(c.name order by c.sort_order) from public.provider_categories c where c.slug = any (e.categories)),
      'items', (select coalesce(jsonb_agg(jsonb_build_object(
           'slug', p.slug, 'title', v.title, 'provider_name', pp.display_name, 'provider_slug', pp.slug, 'category_name', c.name, 'options', s.value -> 'options',
           'price', v.starting_price + coalesce((select sum(o.extra_price) from public.product_version_options o where o.version_id = v.id
                                                  and o.name in (select jsonb_array_elements_text(s.value -> 'options'))), 0),
           'cover_path', (select f.storage_path from public.product_version_photos f where f.version_id = v.id order by f.position limit 1),
           'open', private.product_is_public(p.id) and private.product_day_open(p.id, e.event_day),
           'response', n.response, 'response_note', n.note) order by s.ordinality), '[]'::jsonb)
         from jsonb_array_elements(e.selection) with ordinality s
         join public.products p on p.slug = s.value ->> 'slug'
         join public.product_versions v on v.id = p.published_version_id
         join public.provider_profiles pp on pp.user_id = p.provider_id
         join public.provider_categories c on c.slug = p.category_slug
         left join public.event_plan_invites n on n.plan_id = e.id and n.product_id = p.id),
      'responses', (select coalesce(jsonb_agg(jsonb_build_object('product_slug', p.slug, 'product_title', v.title, 'provider_name', pp.display_name, 'response', n.response, 'note', n.note)
           order by n.responded_at nulls last, pp.display_name), '[]'::jsonb)
         from public.event_plan_invites n join public.products p on p.id = n.product_id
         join public.product_versions v on v.id = p.published_version_id
         join public.provider_profiles pp on pp.user_id = n.provider_id where n.plan_id = e.id)
    ) order by e.created_at desc), '[]'::jsonb)
    from (select * from public.event_plans where customer_id = auth.uid() and (p_id is null or id = p_id) order by created_at desc limit 50) e
    join public.event_types t on t.slug = e.event_type_slug
$function$;
CREATE OR REPLACE FUNCTION private.check_plan_selection(p_items jsonb, p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  it jsonb;
  c record;
  v_out jsonb := '[]'::jsonb;
  v_covered text[] := '{}'::text[];
  v_names text[];
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 5 then
    raise exception '전문가 상품을 1~5개 골라 주세요' using errcode = '22023';
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    select x.* into c from private.plan_candidates(p_event_type, p_day, p_region, p_categories, p_styles) x where x.slug = it ->> 'slug';
    if not found then raise exception '고른 상품 중 조건에 맞지 않거나 예약이 마감된 상품이 있어요. 다시 구성해 주세요' using errcode = '22023'; end if;
    if c.covers && v_covered then raise exception '같은 분야의 상품이 겹쳐요. 분야마다 하나만 골라 주세요' using errcode = '22023'; end if;
    v_covered := v_covered || c.covers;
    if jsonb_typeof(it -> 'options') = 'array' then
      select coalesce(array_agg(distinct o), '{}') into v_names from jsonb_array_elements_text(it -> 'options') o;
    else v_names := '{}'; end if;
    if (select count(*) from public.product_version_options o where o.version_id = c.version_id and o.name = any (v_names)) <> cardinality(v_names) then
      raise exception '고른 옵션이 상품에 없어요. 다시 골라 주세요' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('slug', c.slug, 'options', to_jsonb(v_names)));
  end loop;
  -- 같은 메이트(팀 구성원 포함)가 남은 자리보다 많이 담기지 않게 한다
  if exists (
    select 1 from (
      select u.u as member, count(*) as need
        from jsonb_array_elements(v_out) x join public.products p on p.slug = x.value ->> 'slug'
        cross join lateral private.product_participants(p.id) u(u)
       group by u.u) n
     where n.need > 1
       and private.mate_day_load(n.member, p_day) + n.need > coalesce((select daily_capacity from public.provider_profiles where user_id = n.member), 1)
  ) then
    raise exception '같은 메이트가 두 상품에 함께 들어 있어요. 그날은 한 상품만 고를 수 있어요' using errcode = '22023';
  end if;
  return v_out;
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_reservation_consistency()
 RETURNS TABLE(kind text, reservation_id uuid, product_title text, event_day date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    -- 확정됐는데 일정 행이 없음
    select 'accepted_day_missing'::text, r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'accepted'
       and not exists (select 1 from public.product_availability a where a.product_id = r.product_id and a.day = r.event_day)
    union all
    -- 메이트(팀 구성원 포함)의 하루 예약 가능 수를 넘긴 확정 (트리거로 막혀 있어 0건이어야 함. 한도를 나중에 줄이면 보일 수 있음)
    select 'double_accepted', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'accepted' and r.event_day >= (now() at time zone 'Asia/Seoul')::date
       and exists (select 1 from private.product_participants(r.product_id) u
                    where private.mate_day_load(u, r.event_day) > coalesce((select daily_capacity from public.provider_profiles where user_id = u), 1))
    union all
    -- 답이 없는 오래된 대기 요청 (행사일이 지났는데 requested)
    select 'stale_requested', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'requested' and r.event_day < (now() at time zone 'Asia/Seoul')::date
    order by 4, 1;
end;
$function$;

-- ── 메이트 센터: 하루 예약 가능 수 ─────────────────────────────────────────────
create function public.my_booking_capacity()
returns integer language sql stable security definer set search_path = '' as $$
  select daily_capacity from public.provider_profiles where user_id = auth.uid()
$$;

create function public.provider_set_booking_capacity(p_capacity integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old integer;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_capacity is null or p_capacity not between 1 and 50 then raise exception '하루 예약 가능 수는 1~50건으로 정해 주세요' using errcode = '22023'; end if;
  select daily_capacity into v_old from public.provider_profiles where user_id = v_user and status = 'approved' for update;
  if not found then raise exception '활동 중인 메이트만 바꿀 수 있어요' using errcode = '42501'; end if;
  if v_old = p_capacity then return p_capacity; end if;
  update public.provider_profiles set daily_capacity = p_capacity where user_id = v_user;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider.booking_capacity', 'provider', v_user, jsonb_build_object('daily_capacity', v_old), jsonb_build_object('daily_capacity', p_capacity));
  return p_capacity;
end;
$$;

-- 내 일정표에 보일 날짜별 확정 건수 (팀 상품 포함)
create function public.my_booked_days(p_from date, p_to date)
returns table (day date, booked integer) language sql stable security definer set search_path = '' as $$
  select r.event_day, count(*)::integer from public.product_reservations r
   where auth.uid() is not null and r.status = 'accepted' and r.event_day between p_from and least(p_to, p_from + 400)
     and (r.provider_id = auth.uid()
          or r.product_id in (select t.product_id from public.product_team_members t where t.member_id = auth.uid() and t.status = 'accepted'))
   group by r.event_day order by r.event_day
$$;

revoke all on function private.product_participants(uuid), private.mate_day_load(uuid, date, uuid), private.mate_day_full(uuid, date, uuid),
  private.product_day_full(uuid, date, uuid), private.product_day_open(uuid, date), private.lock_product_day(uuid, date),
  private.guard_mate_capacity(), private.guard_team_join_capacity() from public, anon, authenticated;
revoke all on function public.my_booking_capacity(), public.provider_set_booking_capacity(integer), public.my_booked_days(date, date) from public, anon, authenticated;
grant execute on function public.my_booking_capacity(), public.provider_set_booking_capacity(integer), public.my_booked_days(date, date) to authenticated;
