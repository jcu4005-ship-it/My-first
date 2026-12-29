-- 결제 상태 관리 (테스트 결제 전용). 실제 PG 연동은 없다.
-- * 테스트 결제는 app_settings.test_payments_enabled 가 켜진 환경(로컬·CI)에서만 된다. 운영 기본값은 꺼짐이라 운영에서는 결제가 일어나지 않는다.
-- * 결제가 끝난 순간 예약이 확정된다(바로 결제 예약). 결제가 꺼진 환경에서는 지금처럼 전문가가 수락하면 확정된다.
-- * 금액은 서버(DB)가 합의 금액 또는 "기본 가격 + 고른 옵션"으로 계산한다. 화면에서 보낸 금액은 받지 않는다.
-- * 수수료·정산은 정하지 않았으므로 여기서 계산하지 않는다. 환불 금액 기준도 미정이라, 취소되면 "환불 검토 필요"로만 바꾸고 관리자가 기록한다.

alter table public.app_settings add column test_payments_enabled boolean not null default false;

create table public.reservation_payments (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  mode text not null default 'test' check (mode = 'test'), -- 실제 PG를 붙일 때 값을 추가한다
  amount integer not null check (amount > 0),
  status text not null default 'approved' check (status in ('approved', 'refund_required', 'refunded')),
  refunded_amount integer check (refunded_amount between 0 and amount),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'refunded') = (refunded_amount is not null))
);
create unique index reservation_payments_one_per_reservation on public.reservation_payments (reservation_id); -- 중복 결제 방지
alter table public.reservation_payments enable row level security;
revoke all on public.reservation_payments from public, anon, authenticated;
create trigger reservation_payments_set_updated_at before update on public.reservation_payments for each row execute function private.set_updated_at();
create trigger reservation_payments_no_delete before delete on public.reservation_payments for each row execute function private.block_mutation();

-- 결제 이력: 추가만 되고 고치거나 지울 수 없다
create table public.reservation_payment_events (
  id bigint generated always as identity primary key,
  payment_id uuid not null references public.reservation_payments (id) on delete restrict,
  event text not null check (event in ('approved', 'refund_required', 'refunded')),
  amount integer not null,
  actor_id uuid references public.profiles (id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index reservation_payment_events_payment_idx on public.reservation_payment_events (payment_id, id);
alter table public.reservation_payment_events enable row level security;
revoke all on public.reservation_payment_events from public, anon, authenticated;
create trigger reservation_payment_events_no_update before update on public.reservation_payment_events for each row execute function private.block_mutation();
create trigger reservation_payment_events_no_delete before delete on public.reservation_payment_events for each row execute function private.block_mutation();

create function private.guard_reservation_payment()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.id, new.reservation_id, new.mode, new.amount, new.created_at) is distinct from (old.id, old.reservation_id, old.mode, old.amount, old.created_at) then
    raise exception '결제 기록의 금액은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and (old.status, new.status) not in (('approved', 'refund_required'), ('refund_required', 'refunded')) then
    raise exception '허용되지 않는 결제 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger reservation_payments_guard before update on public.reservation_payments for each row execute function private.guard_reservation_payment();

-- 예약 확정 처리(공통): 전문가 수락과 결제 완료가 같은 규칙을 쓴다. 호출 전에 상품·예약 행을 잠가 둔다
create function private.confirm_reservation(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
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
    perform private.notify(r.customer_id, 'reservation.accepted', '예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
    -- 팀 상품이면 수락한 구성원에게도 일정을 알린다
    perform private.notify(t.member_id, 'team.reservation', '팀 상품 예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/team')
       from public.product_team_members t where t.product_id = r.product_id and t.status = 'accepted';
end;
$$;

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

-- 예약 금액: 합의한 최종 금액이 있으면 그 금액, 없으면 기본 가격 + 고른 옵션 (예약 시점에 저장된 값)
create function private.reservation_amount(p_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select q.amount::bigint from public.reservation_quotes q where q.reservation_id = r.id and q.status = 'accepted' order by q.created_at desc limit 1),
    r.starting_price + coalesce((select sum((o ->> 'extra_price')::bigint) from jsonb_array_elements(r.selected_options) o), 0))
    from public.product_reservations r where r.id = p_id
$$;

create function public.test_payments_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select test_payments_enabled from public.app_settings where id), false)
$$;

create function public.customer_test_pay_reservation(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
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
$$;

-- 예약이 취소되면 결제는 "환불 검토 필요"가 된다 (환불 비율은 미정이라 자동으로 정하지 않는다)
create function private.mark_payment_refund_required()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.reservation_payments;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.reservation_payments set status = 'refund_required' where reservation_id = new.id and status = 'approved' returning * into v;
    if found then
      insert into public.reservation_payment_events (payment_id, event, amount, actor_id, note) values (v.id, 'refund_required', v.amount, auth.uid(), '예약 취소');
    end if;
  end if;
  return new;
end;
$$;
create trigger product_reservations_payment_refund after update on public.product_reservations for each row execute function private.mark_payment_refund_required();

-- 결제한 예약에는 새 금액을 제안할 수 없다
create function private.block_quote_after_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.reservation_payments where reservation_id = new.reservation_id) then
    raise exception '이미 결제한 예약은 금액을 바꿀 수 없어요' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger reservation_quotes_block_after_payment before insert on public.reservation_quotes for each row execute function private.block_quote_after_payment();

-- 내가 고객이거나 전문가인 예약의 금액·결제 상태
create function public.my_reservation_payments()
returns table (reservation_id uuid, amount bigint, payment_status text, mode text, paid_amount integer, refunded_amount integer, paid_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, private.reservation_amount(r.id), coalesce(p.status, 'unpaid'), p.mode, p.amount, p.refunded_amount, p.created_at, p.updated_at
    from public.product_reservations r left join public.reservation_payments p on p.reservation_id = r.id
   where auth.uid() in (r.customer_id, r.provider_id)
   order by r.requested_at desc limit 300
$$;

create function public.admin_list_payments()
returns table (payment_id uuid, reservation_id uuid, product_title text, customer_nickname text, provider_name text, event_day date,
               reservation_status text, mode text, amount integer, status text, refunded_amount integer, created_at timestamptz, history jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    select p.id, r.id, r.product_title, c.nickname, pp.display_name, r.event_day, r.status, p.mode, p.amount, p.status, p.refunded_amount, p.created_at,
           (select jsonb_agg(jsonb_build_object('event', e.event, 'amount', e.amount, 'note', e.note, 'at', e.created_at) order by e.id)
              from public.reservation_payment_events e where e.payment_id = p.id)
      from public.reservation_payments p
      join public.product_reservations r on r.id = p.reservation_id
      join public.profiles c on c.id = r.customer_id
      left join public.provider_profiles pp on pp.user_id = r.provider_id
     order by (p.status = 'refund_required') desc, p.created_at desc limit 200;
end;
$$;

create function public.admin_record_test_refund(p_payment_id uuid, p_amount integer, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.reservation_payments;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reason) not between 2 and 300 then raise exception '환불 사유를 2자 이상 적어 주세요' using errcode = '22023'; end if;
  select * into v from public.reservation_payments where id = p_payment_id for update;
  if not found then raise exception '결제를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.status <> 'refund_required' then raise exception '환불 검토가 필요한 결제만 처리할 수 있어요' using errcode = '22023'; end if;
  if p_amount is null or p_amount < 0 or p_amount > v.amount then raise exception '환불 금액은 0원부터 결제 금액까지예요' using errcode = '22023'; end if;
  update public.reservation_payments set status = 'refunded', refunded_amount = p_amount where id = v.id;
  insert into public.reservation_payment_events (payment_id, event, amount, actor_id, note) values (v.id, 'refunded', p_amount, auth.uid(), v_reason);
  perform private.notify((select customer_id from public.product_reservations where id = v.reservation_id), 'payment.refunded', '[테스트] 환불이 처리되었어요', v_reason, '/me/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason)
  values (auth.uid(), 'admin', 'payment.test_refund', 'reservation_payment', v.id, jsonb_build_object('amount', p_amount), v_reason);
end;
$$;

-- 관리자 대시보드 요약 (테스트 결제와 합의 금액을 나눠서 보여 준다)
create function public.admin_business_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return jsonb_build_object(
    'members', (select count(*) from public.profiles where status = 'active'),
    'providers', (select count(*) from public.provider_profiles where status = 'approved'),
    'reservations_open', (select count(*) from public.product_reservations where status = 'requested'),
    'reservations_confirmed', (select count(*) from public.product_reservations where status = 'accepted'),
    'reservations_cancelled', (select count(*) from public.product_reservations where status = 'cancelled'),
    'agreed_total', (select coalesce(sum(private.reservation_amount(r.id)), 0) from public.product_reservations r where r.status = 'accepted'),
    'test_paid_total', (select coalesce(sum(amount), 0) from public.reservation_payments where status = 'approved'),
    'refund_required', (select count(*) from public.reservation_payments where status = 'refund_required'),
    'categories', (select coalesce(jsonb_agg(x order by x.total desc, x.count desc), '[]'::jsonb) from (
        select c.name, count(*) as count, coalesce(sum(private.reservation_amount(r.id)), 0) as total
          from public.product_reservations r join public.products p on p.id = r.product_id join public.provider_categories c on c.slug = p.category_slug
         where r.status = 'accepted' group by c.name) x));
end;
$$;
revoke all on function private.confirm_reservation(uuid, text) from public, anon, authenticated;
revoke all on function private.reservation_amount(uuid) from public, anon, authenticated;
revoke all on function private.guard_reservation_payment() from public, anon, authenticated;
revoke all on function private.mark_payment_refund_required() from public, anon, authenticated;
revoke all on function private.block_quote_after_payment() from public, anon, authenticated;
revoke all on function public.test_payments_enabled() from public, anon, authenticated;
grant execute on function public.test_payments_enabled() to anon, authenticated;
revoke all on function public.customer_test_pay_reservation(uuid) from public, anon, authenticated;
grant execute on function public.customer_test_pay_reservation(uuid) to authenticated;
revoke all on function public.my_reservation_payments() from public, anon, authenticated;
grant execute on function public.my_reservation_payments() to authenticated;
revoke all on function public.admin_list_payments() from public, anon, authenticated;
grant execute on function public.admin_list_payments() to authenticated;
revoke all on function public.admin_record_test_refund(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.admin_record_test_refund(uuid, integer, text) to authenticated;
revoke all on function public.admin_business_overview() from public, anon, authenticated;
grant execute on function public.admin_business_overview() to authenticated;
