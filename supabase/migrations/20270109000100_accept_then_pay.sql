-- 메이트 수락 후 결제, 확정된 날짜 지우기 막기, 지난 예약의 연락처 가림 (D-069, 대표 승인 2027-01-01)
--  · 결제가 켜진 환경: 요청 → 메이트 수락 = 결제 대기(날짜를 잡아 둠) → 기한 안에 결제하면 확정, 지나면 자동으로 풀린다.
--  · 결제가 꺼진 환경(운영 기본값): 지금처럼 메이트가 수락하면 바로 확정된다.
--  · 결제 기한은 수락한 때부터 24시간과 행사 전날 오후 6시(한국 시각) 중 빠른 때.
-- 기존 예약·결제 데이터는 바꾸거나 지우지 않는다. 새 칸 1개와 새 상태 1개, 함수 수정만 있다.

-- ── 1. 상태와 결제 기한 ──
alter table public.product_reservations add column payment_due_at timestamptz;
comment on column public.product_reservations.payment_due_at is '결제 기한. 결제 대기(awaiting_payment)가 된 예약에만 있다';
alter table public.product_reservations drop constraint product_reservations_status_check;
alter table public.product_reservations add constraint product_reservations_status_check
  check (status in ('requested', 'awaiting_payment', 'accepted', 'declined', 'cancelled'));
alter table public.product_reservations add constraint product_reservations_payment_due_check
  check (status <> 'awaiting_payment' or payment_due_at is not null);

-- 같은 고객이 같은 상품·날짜를 겹쳐 요청하지 못하게 하는 규칙에 결제 대기를 더한다
drop index public.product_reservations_no_duplicate_open;
create unique index product_reservations_no_duplicate_open on public.product_reservations (product_id, customer_id, event_day)
  where status in ('requested', 'awaiting_payment', 'accepted');
create index product_reservations_awaiting_payment on public.product_reservations (provider_id, event_day) where status = 'awaiting_payment';

-- 결제를 받는 환경인가. 실제 결제를 열 때는 이 함수에 조건을 더한다
create function private.payment_required()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.test_payments_enabled()
$$;
-- 결제할 수 있는 마지막 때: 행사 전날 오후 6시 (한국 시각)
create function private.payment_cutoff(p_day date)
returns timestamptz language sql immutable set search_path = '' as $$
  select ((p_day - 1) + time '18:00') at time zone 'Asia/Seoul'
$$;
-- 결제할 시간이 2시간보다 적게 남은 날짜는 요청도 수락도 받지 않는다
create function private.payment_too_late(p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.payment_required() and private.payment_cutoff(p_day) < now() + interval '2 hours'
$$;
revoke all on function private.payment_required() from public, anon, authenticated;
revoke all on function private.payment_cutoff(date) from public, anon, authenticated;
revoke all on function private.payment_too_late(date) from public, anon, authenticated;

-- ── 2. 자리 계산: 확정과, 기한이 남은 결제 대기가 자리를 차지한다 ──
create or replace function private.mate_day_load(p_user uuid, p_day date, p_exclude uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*)::integer from public.product_reservations r
   where (r.status = 'accepted' or (r.status = 'awaiting_payment' and r.payment_due_at > now())) and r.event_day = p_day and r.id is distinct from p_exclude
     and (r.provider_id = p_user
          or r.product_id in (select t.product_id from public.product_team_members t where t.member_id = p_user and t.status = 'accepted'))
$function$;

create or replace function private.guard_mate_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('accepted', 'awaiting_payment') then return new; end if;
  -- 이미 자리를 차지하고 있던 예약이면 다시 세지 않는다
  if tg_op = 'UPDATE' and old.event_day = new.event_day and old.product_id = new.product_id
     and (old.status = 'accepted' or (old.status = 'awaiting_payment' and old.payment_due_at > now())) then return new; end if;
  perform private.lock_product_day(new.product_id, new.event_day);
  if private.product_day_full(new.product_id, new.event_day, new.id) then
    raise exception '이 날짜는 하루 예약 가능 수가 모두 찼어요' using errcode = '23505'; -- 기존 함수들이 "이미 예약이 확정된 날짜"로 안내한다
  end if;
  return new;
end;
$$;

create or replace function private.guard_team_join_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_day date;
  v_new integer;
begin
  if new.status <> 'accepted' or (tg_op = 'UPDATE' and old.status = 'accepted') then return new; end if;
  perform 1 from public.products where id = new.product_id for update;
  for v_day, v_new in
    select event_day, count(*) from public.product_reservations
     where product_id = new.product_id and (status = 'accepted' or (status = 'awaiting_payment' and payment_due_at > now())) and event_day >= (now() at time zone 'Asia/Seoul')::date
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
$function$;

create or replace function private.guard_product_reservation()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_resched boolean := coalesce(current_setting('app.reservation_reschedule', true), '') = 'on';
begin
  if (new.product_id, new.version_id, new.provider_id, new.customer_id, new.product_title,
      new.starting_price, new.selected_options, new.customer_note, new.requested_at)
     is distinct from
     (old.product_id, old.version_id, old.provider_id, old.customer_id, old.product_title,
      old.starting_price, old.selected_options, old.customer_note, old.requested_at)
     or (new.event_day is distinct from old.event_day and not (v_resched and old.status = 'accepted' and new.status = 'accepted')) then
    raise exception '예약 요청의 기본 정보는 바꿀 수 없습니다' using errcode = '23514';
  end if;
  -- 결제 기한은 수락할 때 한 번만 정한다
  if new.payment_due_at is distinct from old.payment_due_at and not (old.status = 'requested' and new.status = 'awaiting_payment') then
    raise exception '결제 기한은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'requested' and new.status in ('awaiting_payment', 'accepted', 'declined', 'cancelled'))
    or (old.status = 'awaiting_payment' and new.status in ('accepted', 'cancelled'))
    or (old.status = 'accepted' and new.status = 'cancelled')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  if new.status in ('accepted', 'awaiting_payment') and old.status is distinct from new.status and not private.provider_is_listable(new.provider_id) then
    raise exception '활동이 중지된 메이트는 예약을 확정할 수 없어요' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ── 3. 기한이 지난 결제 대기 풀기 (5분마다). 자리는 기한이 지난 순간 이미 비어 있고, 여기서는 상태를 정리하고 알린다 ──
create function private.expire_unpaid_reservations(p_product uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, provider_id, product_title, event_day from public.product_reservations
     where status = 'awaiting_payment' and payment_due_at <= now() and (p_product is null or product_id = p_product)
     order by payment_due_at
     for update skip locked
  loop
    update public.product_reservations set status = 'cancelled', provider_note = '결제 기한이 지나 자동으로 취소되었어요', responded_at = now() where id = r.id;
    update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
    perform private.notify(r.customer_id, 'reservation.payment_expired', '결제 기한이 지나 예약이 취소되었어요',
      '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 원하시면 다시 요청해 주세요.', '/me/reservations');
    perform private.notify(r.provider_id, 'reservation.payment_expired', '결제되지 않아 날짜가 다시 열렸어요',
      '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.expire_unpaid_reservations(uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('roundi-expire-unpaid-reservations', '*/5 * * * *', 'select private.expire_unpaid_reservations()');
  end if;
end;
$$;

-- 답이 없는 요청 마감: 결제할 시간이 없어진 요청도 함께 마감한다
create or replace function private.expire_stale_reservations()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, product_title from public.product_reservations
     where status = 'requested' and (event_day < v_today or requested_at < now() - interval '7 days' or private.payment_too_late(event_day))
     order by requested_at
     for update skip locked
  loop
    update public.product_reservations
       set status = 'declined', provider_note = '응답 기간이 지나 자동으로 마감되었어요', responded_at = now()
     where id = r.id;
    perform private.notify(r.customer_id, 'reservation.expired', '예약 요청이 마감되었어요',
      '"' || left(r.product_title, 40) || '" — 메이트 응답이 없어 자동으로 마감되었어요. 다른 날짜나 상품으로 다시 요청해 보세요.', '/me/reservations');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- ── 4. 수락, 결제, 취소 ──
-- 수락 → 결제 대기. 같은 날 다른 요청은 그대로 두어, 결제되지 않으면 다시 수락할 수 있다
create function private.hold_for_payment(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.product_reservations;
  p public.products;
  v_due timestamptz;
begin
  select * into r from public.product_reservations where id = p_id;
  select * into p from public.products where id = r.product_id;
  if p.status <> 'active' then raise exception '판매가 중지되었거나 보관한 상품은 수락할 수 없어요' using errcode = '22023'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 날짜의 요청은 수락할 수 없어요' using errcode = '22023'; end if;
  if private.payment_too_late(r.event_day) then raise exception '행사가 가까워 고객이 결제할 시간이 없어요. 수락할 수 없어요' using errcode = '22023'; end if;
  if not exists (select 1 from public.product_availability where product_id = r.product_id and day = r.event_day and state = 'open') then
    raise exception '이 날짜는 더 이상 열려 있지 않아요. 날짜를 다시 열고 수락해 주세요' using errcode = '22023';
  end if;
  v_due := least(now() + interval '24 hours', private.payment_cutoff(r.event_day));
  begin
    update public.product_reservations set status = 'awaiting_payment', payment_due_at = v_due, provider_note = p_note, responded_at = now() where id = r.id;
  exception when unique_violation then
    raise exception '이미 예약이 확정되었거나 결제를 기다리는 날짜예요' using errcode = '22023';
  end;
  perform private.notify(r.customer_id, 'reservation.awaiting_payment', '메이트가 수락했어요. 결제하면 확정돼요',
    '"' || left(r.product_title, 40) || '" — ' || to_char(v_due at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일" HH24:MI') || '까지 결제해 주세요.', '/me/reservations');
end;
$$;
revoke all on function private.hold_for_payment(uuid, text) from public, anon, authenticated;

-- 확정. 결제 대기에서 오면 수락 때 이미 확인한 조건(판매 상태, 열린 날짜)은 다시 묻지 않는다
create or replace function private.confirm_reservation(p_id uuid, p_note text)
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
    if r.status = 'requested' and p.status <> 'active' then raise exception '판매가 중지되었거나 보관한 상품은 수락할 수 없어요' using errcode = '22023'; end if;
    if r.event_day < v_today then raise exception '지난 날짜의 요청은 수락할 수 없어요' using errcode = '22023'; end if;
    if r.status = 'requested' and not exists (select 1 from public.product_availability where product_id = r.product_id and day = r.event_day and state = 'open') then
      raise exception '이 날짜는 더 이상 열려 있지 않아요. 날짜를 다시 열고 수락해 주세요' using errcode = '22023';
    end if;
    begin
      update public.product_reservations set status = 'accepted', provider_note = case when r.status = 'awaiting_payment' then provider_note else v_note end, responded_at = now() where id = r.id;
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

create or replace function public.provider_respond_reservation(p_id uuid, p_action text, p_note text DEFAULT ''::text)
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
    if private.payment_required() then
      perform private.hold_for_payment(r.id, v_note);
      v_to := 'awaiting_payment';
    else
      perform private.confirm_reservation(r.id, v_note);
      v_to := 'accepted';
    end if;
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

create or replace function public.customer_request_reservation(p_slug text, p_day date, p_option_names text[] DEFAULT '{}'::text[], p_note text DEFAULT ''::text)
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
  if private.payment_too_late(p_day) then
    raise exception '행사가 너무 가까워 결제할 시간이 없어요. 다른 날짜를 골라 주세요' using errcode = '22023';
  end if;
  perform private.expire_unpaid_reservations(p.id); -- 기한이 지난 내 예약이 있으면 먼저 정리한다
  if not private.product_day_open(p.id, p_day) then
    raise exception '메이트가 열어 둔 날짜만 요청할 수 있어요' using errcode = '22023';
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

create or replace function public.customer_test_pay_reservation(p_id uuid)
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
    raise exception '아직 결제를 받을 수 없어요. 메이트가 예약을 수락하면 확정돼요' using errcode = '22023';
  end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform private.lock_product_day(r.product_id, r.event_day);
  perform 1 from public.products where id = r.product_id for update; -- 같은 날짜 동시 결제가 겹치지 않게 상품 단위로 순서를 세운다
  select * into r from public.product_reservations where id = p_id for update;
  if r.status = 'requested' then raise exception '메이트가 수락하면 결제할 수 있어요' using errcode = '22023'; end if;
  if r.status = 'awaiting_payment' and r.payment_due_at <= clock_timestamp() then raise exception '결제 기한이 지났어요. 다시 요청해 주세요' using errcode = '22023'; end if;
  if r.status not in ('awaiting_payment', 'accepted') then raise exception '결제할 수 없는 예약이에요' using errcode = '22023'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 예약은 결제할 수 없어요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_payments where reservation_id = r.id) then raise exception '이미 결제한 예약이에요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_quotes where reservation_id = r.id and status = 'proposed') then
    raise exception '메이트가 제안한 금액에 먼저 답해 주세요' using errcode = '22023';
  end if;
  v_amount := private.reservation_amount(r.id);
  if v_amount is null or v_amount < 1 or v_amount > 1000000000 then raise exception '결제 금액이 정해지지 않았어요' using errcode = '22023'; end if;
  if r.status = 'awaiting_payment' then perform private.confirm_reservation(r.id, ''); end if;
  insert into public.reservation_payments (reservation_id, amount) values (r.id, v_amount) returning id into v_payment;
  insert into public.reservation_payment_events (payment_id, event, amount, actor_id, note) values (v_payment, 'approved', v_amount, v_user, '테스트 결제');
  perform private.notify(r.provider_id, 'payment.approved', '[테스트] 결제된 예약이 있어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'payment.test_approve', 'product_reservation', r.id, jsonb_build_object('amount', v_amount));
  return v_payment;
end;
$function$;

create or replace function public.customer_cancel_reservation(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user for update;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status = 'accepted' then
    raise exception '확정된 예약의 취소는 아직 지원하지 않아요. 메이트에게 직접 문의해 주세요' using errcode = '22023';
  end if;
  if r.status not in ('requested', 'awaiting_payment') then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', responded_at = now() where id = r.id;
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  perform private.notify(r.provider_id, 'reservation.cancelled', '예약 요청이 취소되었어요',
                         '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.cancel', 'product_reservation', r.id, jsonb_build_object('status', r.status), jsonb_build_object('status', 'cancelled'));
end;
$function$;

create or replace function public.provider_cancel_reservation(p_reservation_id uuid, p_reason text)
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
  if r.status not in ('accepted', 'awaiting_payment') then raise exception '확정된 예약만 취소할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소할 수 없어요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', provider_note = v_reason, responded_at = now() where id = r.id;
  -- 처리 중이던 변경 요청·금액 제안은 정리
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
  on conflict (product_id, day) do nothing;
  perform private.notify(r.customer_id, 'reservation.provider_cancelled', '메이트가 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  if r.status = 'accepted' then perform private.notify_admins('admin.provider_cancelled', '메이트가 확정 예약을 취소했어요', left(r.product_title, 60), '/admin/reservations?status=cancelled'); end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (v_user, 'member', 'reservation.provider_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', r.status), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$function$;

create or replace function public.admin_cancel_reservation(p_reservation_id uuid, p_reason text)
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
  if r.status not in ('accepted', 'awaiting_payment') then raise exception '확정된 예약만 취소할 수 있어요' using errcode = '22023'; end if;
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
          jsonb_build_object('status', r.status), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$function$;

-- 탈퇴하거나 활동이 중지된 메이트: 결제를 기다리는 예약도 확정 예약처럼 정리하고 알린다
create or replace function private.on_member_withdrawn_reservations()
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
    update public.product_reservations set status = 'declined', provider_note = '메이트가 탈퇴했어요', responded_at = now()
     where provider_id = new.id and status = 'requested';
    -- 앞으로 있을 확정 예약: 취소하고 상대방에게 알린다
    for r in
      select id, product_id, customer_id, provider_id, product_title, event_day from public.product_reservations
       where status in ('accepted', 'awaiting_payment') and event_day >= v_today and (customer_id = new.id or provider_id = new.id)
       order by event_day
       for update
    loop
      update public.product_reservations
         set status = 'cancelled', responded_at = now(),
             provider_note = case when r.provider_id = new.id then '메이트가 탈퇴해 예약이 취소되었어요' else provider_note end
       where id = r.id;
      update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
      update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
      insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
      on conflict (product_id, day) do nothing;
      if r.customer_id = new.id then
        perform private.notify(r.provider_id, 'reservation.cancelled_by_withdrawal', '고객이 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
      else
        perform private.notify(r.customer_id, 'reservation.cancelled_by_withdrawal', '메이트가 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
      end if;
    end loop;
  end if;
  return new;
end;
$function$;

create or replace function private.notify_customers_on_provider_suspended()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
begin
  if new.status = 'suspended' and old.status is distinct from 'suspended' then
    for r in
      select distinct customer_id, product_title, event_day from public.product_reservations
       where provider_id = new.user_id and status in ('accepted', 'awaiting_payment') and event_day >= (now() at time zone 'Asia/Seoul')::date
    loop
      perform private.notify(r.customer_id, 'reservation.provider_suspended', '예약한 메이트의 활동이 중지되었어요',
        '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 운영팀이 예약을 확인하고 안내드려요.', '/me/reservations');
    end loop;
    perform private.notify_admins('admin.provider_suspended_with_reservations', '활동 중지된 메이트의 확정 예약을 확인해 주세요',
      new.display_name, '/admin/reservations?status=accepted');
  end if;
  return new;
end;
$function$;

-- 금액 제안은 결제하기 전에도 주고받을 수 있다
create or replace function public.provider_propose_quote(p_reservation_id uuid, p_amount integer, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  r public.product_reservations;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 1000000000 then raise exception '금액은 1,000원 이상 10억 원 이하로 입력해 주세요' using errcode = '22023'; end if;
  if char_length(v_note) > 500 then raise exception '설명은 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and provider_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status not in ('accepted', 'awaiting_payment') or (r.status = 'awaiting_payment' and r.payment_due_at <= now()) then raise exception '확정된 예약에만 금액을 제안할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약에는 금액을 제안할 수 없어요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_quotes where reservation_id = r.id and status = 'accepted') then
    raise exception '이미 금액이 합의된 예약이에요' using errcode = '22023';
  end if;
  begin
    insert into public.reservation_quotes (reservation_id, proposed_by, amount, note) values (r.id, v_user, p_amount, nullif(v_note, '')) returning id into v_id;
  exception when unique_violation then
    raise exception '고객 응답을 기다리는 제안이 있어요. 철회한 뒤 다시 제안해 주세요' using errcode = '22023';
  end;
  perform private.notify(r.customer_id, 'quote.proposed', '최종 금액이 제안되었어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(p_amount, 'FM999,999,999,999') || '원', '/me/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'quote.propose', 'product_reservation', r.id, jsonb_build_object('amount', p_amount));
  return v_id;
end;
$function$;

create or replace function public.customer_respond_quote(p_quote_id uuid, p_action text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  q public.reservation_quotes;
  r public.product_reservations;
  v_to text;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'reject') then raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023'; end if;
  select q0.* into q from public.reservation_quotes q0 join public.product_reservations r0 on r0.id = q0.reservation_id
   where q0.id = p_quote_id and r0.customer_id = v_user;
  if not found then raise exception '제안을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into r from public.product_reservations where id = q.reservation_id for update;
  select * into q from public.reservation_quotes where id = q.id for update;
  if q.status <> 'proposed' then raise exception '이미 처리된 제안이에요' using errcode = '22023'; end if;
  if r.status not in ('accepted', 'awaiting_payment') then raise exception '확정된 예약이 아니에요' using errcode = '22023'; end if;
  v_to := case p_action when 'accept' then 'accepted' else 'rejected' end;
  update public.reservation_quotes set status = v_to, responded_at = now() where id = q.id;
  perform private.notify(r.provider_id, 'quote.' || v_to,
    case v_to when 'accepted' then '금액 제안이 수락되었어요' else '금액 제안이 거절되었어요' end,
    '"' || left(r.product_title, 40) || '"', '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'quote.' || p_action, 'product_reservation', r.id, jsonb_build_object('amount', q.amount));
  return v_to;
end;
$function$;

-- 대화도 이어진다
create or replace function public.reservation_chat(p_reservation_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('reservation_id', r.id, 'product_title', r.product_title, 'event_day', r.event_day, 'status', r.status,
      'i_am', case when r.customer_id = auth.uid() then 'customer' else 'provider' end,
      'other_name', case when r.customer_id = auth.uid() then pp.display_name else c.nickname end,
      'can_send', r.status in ('requested', 'awaiting_payment', 'accepted'),
      'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'at', m.created_at) order by m.id)
                              from (select * from public.reservation_messages where reservation_id = r.id order by id desc limit 200) m), '[]'::jsonb))
    from public.product_reservations r join public.profiles c on c.id = r.customer_id join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.id = p_reservation_id and auth.uid() in (r.customer_id, r.provider_id)
$function$;

create or replace function public.send_reservation_message(p_reservation_id uuid, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_other uuid;
  v_link text := '/chat/' || p_reservation_id::text;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then raise exception '이용할 수 없는 계정이에요' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and v_user in (customer_id, provider_id);
  if not found then raise exception '대화를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status not in ('requested', 'awaiting_payment', 'accepted') then raise exception '끝난 예약에는 메시지를 보낼 수 없어요' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 1000 then raise exception '메시지는 1~1000자로 적어 주세요' using errcode = '22023'; end if;
  if (select count(*) from public.reservation_messages where sender_id = v_user and created_at > now() - interval '1 minute') >= 20 then
    raise exception '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요' using errcode = '54000';
  end if;
  insert into public.reservation_messages (reservation_id, sender_id, body) values (r.id, v_user, v_body);
  v_other := case when v_user = r.customer_id then r.provider_id else r.customer_id end;
  if not exists (select 1 from public.notifications where user_id = v_other and kind = 'chat.message' and link = v_link and read_at is null) then
    perform private.notify(v_other, 'chat.message', '새 메시지가 왔어요', '"' || left(r.product_title, 40) || '"', v_link);
  end if;
end;
$function$;

create or replace function private.order_status(p_statuses text[])
returns text language sql immutable set search_path = '' as $$
  select case
    when 'requested' = any (p_statuses) or 'awaiting_payment' = any (p_statuses) then 'pending'
    when not ('accepted' = any (p_statuses)) then 'closed'
    when 'declined' = any (p_statuses) or 'cancelled' = any (p_statuses) then 'partial'
    else 'confirmed'
  end
$$;

-- 화면에 결제 기한을 보여 준다 (반환 칸 추가라 지우고 다시 만든다. 데이터는 그대로)
drop function public.my_reservation_payments();
create function public.my_reservation_payments()
 RETURNS TABLE(reservation_id uuid, amount bigint, payment_status text, mode text, paid_amount integer, refunded_amount integer, paid_at timestamp with time zone, updated_at timestamp with time zone, payment_due_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.id, private.reservation_amount(r.id), coalesce(p.status, 'unpaid'), p.mode, p.amount, p.refunded_amount, p.created_at, p.updated_at,
         case when r.status = 'awaiting_payment' then r.payment_due_at end
    from public.product_reservations r left join public.reservation_payments p on p.reservation_id = r.id
   where auth.uid() in (r.customer_id, r.provider_id)
   order by r.requested_at desc limit 300
$function$;
revoke all on function public.my_reservation_payments() from public, anon;
grant execute on function public.my_reservation_payments() to authenticated;

-- ── 5. 확정되었거나 결제를 기다리는 예약이 있는 날짜는 지울 수 없다 (C1) ──
create function private.guard_booked_day_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.product_reservations r
              where r.product_id = old.product_id and r.event_day = old.day and r.event_day >= (now() at time zone 'Asia/Seoul')::date
                and (r.status = 'accepted' or (r.status = 'awaiting_payment' and r.payment_due_at > now()))) then
    raise exception '%월 %일은 확정되었거나 결제를 기다리는 예약이 있어 지울 수 없어요. 새 예약을 막으려면 "받지 않기"를 눌러 주세요',
      extract(month from old.day)::int, extract(day from old.day)::int using errcode = '22023';
  end if;
  return old;
end;
$$;
revoke all on function private.guard_booked_day_delete() from public, anon, authenticated;
create trigger product_availability_keep_booked before delete on public.product_availability
  for each row execute function private.guard_booked_day_delete();

-- ── 6. 행사 30일 뒤 서로의 연락처를 가린다. 진행 중인 신고가 있으면 해결될 때까지 보인다 (Q6) ──
create function private.contact_hidden(p_reservation uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_day + 30 < (now() at time zone 'Asia/Seoul')::date
     and not exists (select 1 from public.product_disputes d where d.reservation_id = p_reservation and d.status in ('open', 'in_review'))
$$;
revoke all on function private.contact_hidden(uuid, date) from public, anon, authenticated;
drop function public.my_reservation_contacts();
create function public.my_reservation_contacts()
returns table (reservation_id uuid, mine text, theirs text, hidden boolean)
language sql stable security definer set search_path = '' as $$
  select r.id,
         (select c.contact from public.reservation_contacts c where c.reservation_id = r.id and c.user_id = auth.uid()),
         case when not private.contact_hidden(r.id, r.event_day) then
           (select c.contact from public.reservation_contacts c where c.reservation_id = r.id and c.user_id <> auth.uid()) end,
         private.contact_hidden(r.id, r.event_day)
    from public.product_reservations r
   where auth.uid() in (r.customer_id, r.provider_id) and r.status = 'accepted'
$$;
revoke all on function public.my_reservation_contacts() from public, anon;
grant execute on function public.my_reservation_contacts() to authenticated;
create or replace function public.set_reservation_contact(p_reservation_id uuid, p_contact text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.product_reservations;
  v_contact text := btrim(coalesce(p_contact, ''));
begin
  if auth.uid() is null then raise exception 'forbidden: 로그인이 필요합니다' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_reservation_id;
  if not found or auth.uid() not in (r.customer_id, r.provider_id) then
    raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if r.status <> 'accepted' then raise exception '확정된 예약에서만 연락처를 남길 수 있어요' using errcode = '23514'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 예약에는 연락처를 남길 수 없어요' using errcode = '23514'; end if;
  if char_length(v_contact) < 5 or char_length(v_contact) > 100 then raise exception '연락처는 5~100자로 입력해 주세요' using errcode = '22023'; end if;
  insert into public.reservation_contacts (reservation_id, user_id, contact) values (p_reservation_id, auth.uid(), v_contact)
  on conflict (reservation_id, user_id) do update set contact = excluded.contact, updated_at = now();
  perform private.notify(case when auth.uid() = r.customer_id then r.provider_id else r.customer_id end,
    'reservation.contact_shared', '상대방이 연락처를 남겼어요', '"' || left(r.product_title, 40) || '" 예약에서 확인하세요',
    case when auth.uid() = r.customer_id then '/provider/reservations' else '/me/reservations' end);
end;
$function$;
