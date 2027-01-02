-- 예약 재설계 (D-079): 확정 전 금액 확인, 고객 바로 취소, 시간·장소, 메이트 탈퇴 정리
-- 상태 값은 늘리지 않는다. 금액을 확인하는 동안에도 '결제 대기'와 같은 자리(awaiting_payment)를 잡아 두어,
-- 하루 예약 가능 수와 이중 예약 방지 규칙이 그대로 적용된다. price_agreed_at 이 비어 있으면 금액 확인 중이다.

alter table public.product_reservations
  add column price_agreed_at timestamptz,
  add column ended_by text check (ended_by in ('customer', 'provider', 'admin', 'system')),
  add column end_code text check (end_code in ('date', 'region', 'condition', 'price', 'other')),
  add column end_note text check (char_length(end_note) <= 500);
comment on column public.product_reservations.price_agreed_at is '고객과 메이트가 금액을 확인한 때. 등록 가격 그대로 수락하면 수락한 때';
comment on column public.product_reservations.ended_by is '거절·취소한 쪽. 이 변경 전에 끝난 예약은 알 수 없어 비어 있다';
update public.product_reservations set price_agreed_at = responded_at where status = 'awaiting_payment';

-- ── 상태 기록 ────────────────────────────────────────────────
create table public.reservation_status_history (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  from_status text,
  to_status text not null,
  event_day date not null,
  price_agreed boolean not null,
  actor text not null check (actor in ('customer', 'provider', 'admin', 'system')),
  created_at timestamptz not null default now()
);
create index reservation_status_history_reservation on public.reservation_status_history (reservation_id, id);
alter table public.reservation_status_history enable row level security;
revoke all on public.reservation_status_history from public, anon, authenticated;
create trigger reservation_status_history_frozen before update or delete on public.reservation_status_history
  for each row execute function private.block_mutation();

/* 지금 이 예약을 바꾸고 있는 쪽 */
create function private.reservation_actor(p_customer uuid, p_provider uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() = p_customer then 'customer' when auth.uid() = p_provider then 'provider'
              when private.is_admin() then 'admin' else 'system' end
$$;

create function private.set_reservation_end() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('declined', 'cancelled') and old.status is distinct from new.status and new.ended_by is null then
    new.ended_by := private.reservation_actor(new.customer_id, new.provider_id);
  end if;
  return new;
end;
$$;
create trigger product_reservations_end before update of status on public.product_reservations
  for each row execute function private.set_reservation_end();

create function private.log_reservation_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.reservation_status_history (reservation_id, to_status, event_day, price_agreed, actor)
    values (new.id, new.status, new.event_day, new.price_agreed_at is not null, private.reservation_actor(new.customer_id, new.provider_id));
  elsif (new.status, new.event_day, new.price_agreed_at) is distinct from (old.status, old.event_day, old.price_agreed_at) then
    insert into public.reservation_status_history (reservation_id, from_status, to_status, event_day, price_agreed, actor)
    values (new.id, old.status, new.status, new.event_day, new.price_agreed_at is not null,
            case when new.status in ('declined', 'cancelled') then coalesce(new.ended_by, 'system') else private.reservation_actor(new.customer_id, new.provider_id) end);
  end if;
  return new;
end;
$$;
create trigger product_reservations_history after insert or update on public.product_reservations
  for each row execute function private.log_reservation_status();

create function public.admin_reservation_history(p_id uuid)
returns table (from_status text, to_status text, event_day date, price_agreed boolean, actor text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select h.from_status, h.to_status, h.event_day, h.price_agreed, h.actor, h.created_at
    from public.reservation_status_history h where h.reservation_id = p_id order by h.id;
end;
$$;
revoke all on function public.admin_reservation_history(uuid) from public, anon;
grant execute on function public.admin_reservation_history(uuid) to authenticated;

-- ── 메이트 탈퇴 정리 ─────────────────────────────────────────
create table public.provider_withdrawals (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  requested_at timestamptz not null default now(),
  due_at timestamptz not null default now() + interval '14 days'
);
comment on table public.provider_withdrawals is '탈퇴를 신청하고 남은 예약을 정리하는 메이트. 있는 동안 새 예약을 받지 않는다. 늦어도 due_at 에 탈퇴가 끝난다';
alter table public.provider_withdrawals enable row level security;
revoke all on public.provider_withdrawals from public, anon, authenticated;

create function private.is_leaving(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.provider_withdrawals where user_id = p_user)
$$;

/* 사업자 확인을 마치고 활동이 중지되지 않은 메이트. 이미 잡아 둔 예약을 확정할 때 쓴다 */
CREATE FUNCTION private.provider_in_standing(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.provider_profiles where user_id = p_user and status = 'approved')
     and exists (select 1 from public.provider_business where user_id = p_user)
     and exists (select 1 from public.profiles where id = p_user and status = 'active')
$function$;

/* 새 예약을 받을 수 있는 메이트: 탈퇴를 신청한 메이트는 뺀다 */
create or replace function private.provider_is_listable(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.provider_in_standing(p_user) and not private.is_leaving(p_user)
$$;

CREATE OR REPLACE FUNCTION private.can_sell(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not private.is_leaving(p_user)
     and exists (select 1 from public.provider_profiles where user_id = p_user and status = 'approved')
     and exists (select 1 from public.provider_business where user_id = p_user)
     and exists (select 1 from public.profiles where id = p_user and status = 'active')
     and not exists (select 1 from public.provider_applications
                      where applicant_id = p_user and kind = 'business_change'
                        and status in ('submitted', 'reviewing', 'revision_requested'))
$function$;

-- ── 예약 규칙 ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.guard_product_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  -- 기한은 수락할 때 정하고, 고객이 금액에 동의하면 결제 기한으로 한 번만 바뀐다
  if new.payment_due_at is distinct from old.payment_due_at and not (old.status = 'requested' and new.status = 'awaiting_payment')
     and not (old.status = 'awaiting_payment' and new.status = 'awaiting_payment' and old.price_agreed_at is null and new.price_agreed_at is not null) then
    raise exception '결제 기한은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if old.price_agreed_at is not null and new.price_agreed_at is distinct from old.price_agreed_at then
    raise exception '확인한 금액 기록은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if old.status in ('declined', 'cancelled') and (new.ended_by, new.end_code, new.end_note) is distinct from (old.ended_by, old.end_code, old.end_note) then
    raise exception '끝난 예약의 기록은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'requested' and new.status in ('awaiting_payment', 'accepted', 'declined', 'cancelled'))
    or (old.status = 'awaiting_payment' and new.status in ('accepted', 'cancelled'))
    or (old.status = 'accepted' and new.status = 'cancelled')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  if new.status in ('accepted', 'awaiting_payment') and old.status is distinct from new.status and not (
       case when old.status = 'requested' then private.provider_is_listable(new.provider_id) else private.provider_in_standing(new.provider_id) end) then
    raise exception '활동이 중지된 메이트는 예약을 확정할 수 없어요' using errcode = '22023';
  end if;
  return new;
end;
$function$;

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
    if r.status = 'requested' and p.status <> 'active' then raise exception '판매가 중지되었거나 보관한 상품은 수락할 수 없어요' using errcode = '22023'; end if;
    if r.event_day < v_today then raise exception '지난 날짜의 요청은 수락할 수 없어요' using errcode = '22023'; end if;
    if r.status = 'requested' and not exists (select 1 from public.product_availability where product_id = r.product_id and day = r.event_day and state = 'open') then
      raise exception '이 날짜는 더 이상 열려 있지 않아요. 날짜를 다시 열고 수락해 주세요' using errcode = '22023';
    end if;
    begin
      update public.product_reservations set status = 'accepted', provider_note = case when r.status = 'awaiting_payment' then provider_note else v_note end, price_agreed_at = coalesce(price_agreed_at, now()), responded_at = now() where id = r.id;
    exception when unique_violation then
      raise exception '이미 예약이 확정된 날짜예요' using errcode = '22023';
    end;
    -- 이 예약의 메이트(팀 상품이면 구성원 포함)가 확정된 예약만으로 다 찼을 때, 그 메이트의 같은 날 대기 요청만 (다른 상품이라도) 먼저 요청한 순서로 거절
    for o in
      select w.id, w.customer_id, w.product_title from public.product_reservations w
       where w.event_day = r.event_day and w.status = 'requested' and w.id <> r.id
         and exists (select 1 from private.product_participants(w.product_id) u
                      where u in (select private.product_participants(r.product_id)) and private.mate_day_confirmed_full(u, r.event_day))
       order by w.requested_at, w.id for update of w
    loop
      update public.product_reservations set status = 'declined', provider_note = '같은 날 다른 예약이 확정되었어요', ended_by = 'system', end_code = 'date', responded_at = now() where id = o.id;
      perform private.notify(o.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                             '"' || left(o.product_title, 40) || '" — 같은 날 다른 예약이 확정되었어요.', '/me/reservations');
    end loop;
    perform private.notify(r.customer_id, 'reservation.accepted', '예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
    -- 팀 상품이면 수락한 구성원에게도 일정을 알린다
    perform private.notify(t.member_id, 'team.reservation', '팀 상품 예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/team')
       from public.product_team_members t where t.product_id = r.product_id and t.status = 'accepted';
end;
$function$;

CREATE OR REPLACE FUNCTION private.decline_waiting_after_reschedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o record;
  n integer := 0;
begin
  -- 먼저 요청한 사람부터. 다른 메이트에게 요청한 사람은 건드리지 않는다
  for o in
    select w.id, w.customer_id, w.product_title, w.requested_at
      from public.product_reservations w
     where w.event_day = new.event_day and w.status = 'requested'
       and exists (select 1 from private.product_participants(w.product_id) u
                    where u in (select private.product_participants(new.product_id)) and private.mate_day_confirmed_full(u, new.event_day))
     order by w.requested_at, w.id for update of w
  loop
    n := n + 1;
    update public.product_reservations set status = 'declined', provider_note = '다른 예약의 날짜가 바뀌면서 이 날짜가 마감되었어요', ended_by = 'system', end_code = 'date', responded_at = now() where id = o.id;
    perform private.notify(o.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
      '"' || left(o.product_title, 40) || '" — 다른 예약의 날짜가 바뀌면서 ' || to_char(new.event_day, 'YYYY-MM-DD') || ' 예약이 마감되었어요.', '/me/reservations');
    insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
    values (auth.uid(), 'system', 'reservation.auto_decline', 'product_reservation', o.id,
            jsonb_build_object('status', 'requested', 'requested_at', o.requested_at),
            jsonb_build_object('status', 'declined', 'event_day', new.event_day, 'order', n, 'moved_reservation_id', new.id),
            '날짜 변경 승인으로 하루 예약 가능 수가 찼음');
  end loop;
  if n > 0 then
    perform private.notify(new.provider_id, 'reservation.waiting_closed', '기다리던 요청 ' || n || '건이 자동으로 거절되었어요',
      to_char(new.event_day, 'YYYY-MM-DD') || ' 예약이 모두 찼어요. 고객에게는 사유를 알렸어요.', '/provider/reservations');
  end if;
  return new;
end;
$function$;

drop function private.hold_for_payment(uuid, text);
/* 날짜를 잡아 둔다. p_amount 가 있으면 고객이 그 금액에 동의할 때까지, 없으면 결제할 때까지 */
create function private.price_due(p_day date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  -- 24시간 안. 결제를 받으면 그 뒤에 결제할 두 시간을 남기고, 아니면 행사 전날 오후 6시까지(급하면 적어도 두 시간, 당일은 넘기지 않음)
  select case when private.payment_required() then least(now() + interval '24 hours', private.payment_cutoff(p_day) - interval '2 hours')
              else least(now() + interval '24 hours', greatest(private.payment_cutoff(p_day), now() + interval '2 hours'), (p_day + 1)::timestamp at time zone 'Asia/Seoul') end
$$;

CREATE FUNCTION private.hold_reservation(p_id uuid, p_note text, p_amount integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_amount is null then
    v_due := least(now() + interval '24 hours', private.payment_cutoff(r.event_day));
  else
    v_due := private.price_due(r.event_day);
    if v_due < now() + interval '30 minutes' then raise exception '행사가 가까워 고객이 금액을 확인할 시간이 없어요. 등록한 가격으로만 수락할 수 있어요' using errcode = '22023'; end if;
  end if;
  begin
    update public.product_reservations set status = 'awaiting_payment', payment_due_at = v_due, price_agreed_at = case when p_amount is null then now() end, provider_note = p_note, responded_at = now() where id = r.id;
  exception when unique_violation then
    raise exception '이미 예약이 확정되었거나 결제를 기다리는 날짜예요' using errcode = '22023';
  end;
  if p_amount is not null then
    insert into public.reservation_quotes (reservation_id, proposed_by, amount, note) values (r.id, r.provider_id, p_amount, nullif(p_note, ''));
    perform private.notify(r.customer_id, 'quote.proposed', '최종 금액을 확인해 주세요',
      '"' || left(r.product_title, 40) || '" ' || to_char(p_amount, 'FM999,999,999,999') || '원 — ' || to_char(v_due at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일" HH24:MI') || '까지 동의하면 ' ||
      case when private.payment_required() then '결제할 수 있습니다.' else '예약이 확정됩니다.' end, '/me/reservations#r-' || r.id);
    return;
  end if;
  perform private.notify(r.customer_id, 'reservation.awaiting_payment', '메이트가 수락했어요. 결제하면 확정돼요',
    '"' || left(r.product_title, 40) || '" — ' || to_char(v_due at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일" HH24:MI') || '까지 결제해 주세요.', '/me/reservations');
end;
$function$;

drop function public.provider_respond_reservation(uuid, text, text);
CREATE FUNCTION public.provider_respond_reservation(p_id uuid, p_action text, p_note text DEFAULT ''::text, p_amount integer DEFAULT NULL::integer, p_reason text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  v_to text;
  v_listed bigint;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'decline') then
    raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;

  if p_amount is not null and (p_amount < 1000 or p_amount > 1000000000) then raise exception '금액은 1,000원 이상 10억 원 이하로 입력해 주세요' using errcode = '22023'; end if;
  if p_reason is not null and p_reason not in ('date', 'region', 'condition', 'price', 'other') then raise exception '거절 사유를 골라 주세요' using errcode = '22023'; end if;

  select * into r from public.product_reservations where id = p_id and provider_id = v_user;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform private.lock_product_day(r.product_id, r.event_day); -- 같은 메이트의 다른 상품과도 순서를 세운다
  -- 상품 단위로 직렬화: 같은 날짜의 동시 수락이 겹치지 않게 한다
  perform 1 from public.products where id = r.product_id for update;
  select * into r from public.product_reservations where id = p_id for update;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;
  -- 화면에 보인 기한이 지나면, 정리 작업이 돌기 전이라도 답할 수 없다
  if public.answer_deadline_on() and private.answer_deadline(r.answer_due_at, r.event_day) <= clock_timestamp() then
    raise exception '답변 기한이 지나 마감된 요청입니다' using errcode = '22023';
  end if;

  if p_action = 'accept' then
    -- 등록한 가격과 다르면 고객이 동의해야 확정된다. 상담 후 정하는 상품은 등록 가격이 없으니 금액을 꼭 적는다
    select case when v.price_type <> 'consult' then private.reservation_amount(r.id) end into v_listed from public.product_versions v where v.id = r.version_id;
    if v_listed is null and p_amount is null then raise exception '등록한 가격이 없는 상품입니다. 최종 금액을 적어 주세요' using errcode = '22023'; end if;
    if p_amount is not null and p_amount is distinct from v_listed then
      perform private.hold_reservation(r.id, v_note, p_amount);
      v_to := 'awaiting_price';
    elsif private.payment_required() then
      perform private.hold_reservation(r.id, v_note, null);
      v_to := 'awaiting_payment';
    else
      perform private.confirm_reservation(r.id, v_note);
      v_to := 'accepted';
    end if;
  else
    update public.product_reservations set status = 'declined', provider_note = v_note, end_code = coalesce(p_reason, 'other'), responded_at = now() where id = r.id;
    v_to := 'declined';
    perform private.notify(r.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                           '"' || left(r.product_title, 40) || '"' || case when v_note <> '' then ' — ' || left(v_note, 100) else '' end, '/me/reservations');
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.' || p_action, 'product_reservation', r.id,
          jsonb_build_object('status', 'requested'), jsonb_build_object('status', v_to, 'event_day', r.event_day, 'amount', p_amount));
  return v_to;
end;
$function$;
revoke all on function public.provider_respond_reservation(uuid, text, text, integer, text) from public, anon;
grant execute on function public.provider_respond_reservation(uuid, text, text, integer, text) to authenticated;

CREATE OR REPLACE FUNCTION public.provider_propose_quote(p_reservation_id uuid, p_amount integer, p_note text DEFAULT ''::text)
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
  if r.price_agreed_at is not null then raise exception '금액이 확정된 예약이에요. 확정한 뒤에는 금액을 바꿀 수 없어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약에는 금액을 제안할 수 없어요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_quotes where reservation_id = r.id and status = 'accepted') then
    raise exception '이미 금액이 합의된 예약이에요' using errcode = '22023';
  end if;
  -- 금액을 확인하는 중이면 고쳐 보낸 금액이 앞의 제안을 대신한다. 기한은 그대로다
  if r.status = 'awaiting_payment' then
    update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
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

CREATE OR REPLACE FUNCTION public.provider_withdraw_quote(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  q public.reservation_quotes;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into q from public.reservation_quotes where id = p_quote_id and proposed_by = auth.uid() for update;
  if not found then raise exception '제안을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if q.status <> 'proposed' then raise exception '이미 처리된 제안이에요' using errcode = '22023'; end if;
  if exists (select 1 from public.product_reservations where id = q.reservation_id and status = 'awaiting_payment' and price_agreed_at is null) then
    raise exception '고객이 확인하고 있는 금액이에요. 금액을 고쳐 다시 보내거나 예약을 취소해 주세요' using errcode = '22023';
  end if;
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where id = q.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.customer_respond_quote(p_quote_id uuid, p_action text)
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
  select * into r from public.product_reservations where id = q.reservation_id;
  perform private.lock_product_day(r.product_id, r.event_day); -- 확정·결제와 같은 순서로 잠근다
  perform 1 from public.products where id = r.product_id for update;
  select * into r from public.product_reservations where id = r.id for update;
  select * into q from public.reservation_quotes where id = q.id for update;
  if q.status <> 'proposed' then raise exception '이미 처리된 제안이에요' using errcode = '22023'; end if;
  if r.status not in ('accepted', 'awaiting_payment') then raise exception '확정된 예약이 아니에요' using errcode = '22023'; end if;
  if r.status = 'awaiting_payment' and r.price_agreed_at is null and r.payment_due_at <= clock_timestamp() then
    raise exception '금액을 확인할 수 있는 기한이 지났어요. 다시 요청해 주세요' using errcode = '22023';
  end if;
  v_to := case p_action when 'accept' then 'accepted' else 'rejected' end;
  update public.reservation_quotes set status = v_to, responded_at = now() where id = q.id;
  perform private.notify(r.provider_id, 'quote.' || v_to,
    case v_to when 'accepted' then '금액 제안이 수락되었어요' else '금액 제안이 거절되었어요' end,
    '"' || left(r.product_title, 40) || '"', '/provider/reservations');
  if r.status = 'awaiting_payment' and r.price_agreed_at is null then
    if p_action = 'reject' then
      update public.product_reservations set status = 'cancelled', end_code = 'price', responded_at = now() where id = r.id;
    elsif private.payment_required() then
      update public.product_reservations set price_agreed_at = now(), payment_due_at = least(now() + interval '24 hours', private.payment_cutoff(r.event_day)) where id = r.id;
    else
      perform private.confirm_reservation(r.id, '');
    end if;
  elsif p_action = 'accept' and r.price_agreed_at is null then
    update public.product_reservations set price_agreed_at = now() where id = r.id; -- 확정한 뒤 금액을 정하던 예전 예약
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'quote.' || p_action, 'product_reservation', r.id, jsonb_build_object('amount', q.amount));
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
    raise exception '아직 결제를 받을 수 없어요. 메이트가 예약을 수락하면 확정돼요' using errcode = '22023';
  end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform private.lock_product_day(r.product_id, r.event_day);
  perform 1 from public.products where id = r.product_id for update; -- 같은 날짜 동시 결제가 겹치지 않게 상품 단위로 순서를 세운다
  select * into r from public.product_reservations where id = p_id for update;
  if r.status = 'requested' then raise exception '메이트가 수락하면 결제할 수 있어요' using errcode = '22023'; end if;
  if r.status = 'awaiting_payment' and r.payment_due_at <= clock_timestamp() then raise exception '결제 기한이 지났어요. 다시 요청해 주세요' using errcode = '22023'; end if;
  if r.status = 'awaiting_payment' and r.price_agreed_at is null then raise exception '메이트가 제안한 금액에 먼저 답해 주세요' using errcode = '22023'; end if;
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

CREATE OR REPLACE FUNCTION private.expire_unpaid_reservations(p_product uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, provider_id, product_title, event_day, price_agreed_at is null as price from public.product_reservations
     where status = 'awaiting_payment' and payment_due_at <= now() and (p_product is null or product_id = p_product)
     order by payment_due_at
     for update skip locked
  loop
    update public.product_reservations set status = 'cancelled', ended_by = 'system', end_code = case when r.price then 'price' end,
           provider_note = case when r.price then '금액 확인 기한이 지나 자동으로 취소되었습니다' else '결제 기한이 지나 자동으로 취소되었어요' end, responded_at = now() where id = r.id;
    update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
    perform private.notify(r.customer_id, case when r.price then 'reservation.price_expired' else 'reservation.payment_expired' end,
      case when r.price then '금액 확인 기한이 지나 예약이 취소되었습니다' else '결제 기한이 지나 예약이 취소되었어요' end,
      '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 원하시면 다시 요청해 주세요.', '/me/reservations');
    perform private.notify(r.provider_id, case when r.price then 'reservation.price_expired' else 'reservation.payment_expired' end,
      case when r.price then '고객이 금액에 답하지 않아 날짜가 다시 열렸습니다' else '결제되지 않아 날짜가 다시 열렸어요' end,
      '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- ── 고객 바로 취소 ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.customer_cancel_reservation(p_id uuid)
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
    raise exception '확정된 예약은 취소 화면에서 취소 정책을 확인한 뒤 취소해 주세요' using errcode = '22023';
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

create function public.customer_cancel_confirmed_reservation(p_id uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reason) > 500 then raise exception '사유는 500자까지 적을 수 있습니다' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약이 아닙니다' using errcode = '22023'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 예약은 취소할 수 없습니다' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', end_note = nullif(v_reason, ''), responded_at = now() where id = r.id;
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
  on conflict (product_id, day) do nothing;
  perform private.notify(r.provider_id, 'reservation.customer_cancelled', '고객이 확정된 예약을 취소했습니다',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'FMMM"월" FMDD"일"') || ' — 날짜가 다시 열렸습니다.', '/provider/reservations?tab=past#r-' || r.id);
  if exists (select 1 from public.reservation_payments where reservation_id = r.id) then
    perform private.notify_admins('admin.customer_cancelled_paid', '결제한 예약이 취소되었습니다. 환불을 확인해 주세요', left(r.product_title, 60), '/admin/payments');
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (v_user, 'member', 'reservation.customer_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), nullif(v_reason, ''));
end;
$$;
revoke all on function public.customer_cancel_confirmed_reservation(uuid, text) from public, anon;
grant execute on function public.customer_cancel_confirmed_reservation(uuid, text) to authenticated;

/* 취소하기 전에 보여 줄 것: 예약할 때의 취소 정책과 지금까지 결제한 금액 */
create function public.my_cancel_terms(p_id uuid)
returns table (policy text, paid_amount integer)
language sql stable security definer set search_path = '' as $$
  select v.cancellation_policy, (select p.amount from public.reservation_payments p where p.reservation_id = r.id and p.status = 'approved')
    from public.product_reservations r join public.product_versions v on v.id = r.version_id
   where r.id = p_id and r.customer_id = auth.uid()
$$;
revoke all on function public.my_cancel_terms(uuid) from public, anon;
grant execute on function public.my_cancel_terms(uuid) to authenticated;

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
  if p_kind = 'cancel' then raise exception '예약 취소는 메이트의 승인 없이 바로 할 수 있습니다. 취소 화면에서 취소해 주세요' using errcode = '22023'; end if;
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
      update public.product_reservations set status = 'cancelled', ended_by = 'customer', provider_note = coalesce(nullif(v_note, ''), provider_note), responded_at = now() where id = r.id;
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

-- ── 시간과 장소 (안내용. 예약 단위는 그대로 하루다) ─────────────
create table public.reservation_event_info (
  reservation_id uuid primary key references public.product_reservations (id) on delete restrict,
  start_time time,
  region text check (region in ('서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주')),
  venue text check (char_length(venue) between 1 and 200),
  updated_at timestamptz not null default now()
);
comment on table public.reservation_event_info is '고객이 적은 행사 시작 시간·지역·상세 장소. 비어 있으면 아직 미정. 상세 장소는 예약이 확정된 메이트에게만 보인다';
alter table public.reservation_event_info enable row level security;
revoke all on public.reservation_event_info from public, anon, authenticated;

create function private.save_event_info(p_id uuid, p_start time, p_region text, p_venue text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_region text := nullif(btrim(coalesce(p_region, '')), '');
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_changed integer;
begin
  if char_length(v_venue) > 200 then raise exception '장소는 200자까지 적을 수 있습니다' using errcode = '22023'; end if;
  if v_region is not null and v_region not in ('서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주') then raise exception '지역을 다시 골라 주세요' using errcode = '22023'; end if;
  if p_start is null and v_region is null and v_venue is null and not exists (select 1 from public.reservation_event_info where reservation_id = p_id) then return false; end if;
  insert into public.reservation_event_info (reservation_id, start_time, region, venue) values (p_id, p_start, v_region, v_venue)
  on conflict (reservation_id) do update set start_time = excluded.start_time, region = excluded.region, venue = excluded.venue, updated_at = now()
    where (reservation_event_info.start_time, reservation_event_info.region, reservation_event_info.venue) is distinct from (excluded.start_time, excluded.region, excluded.venue);
  get diagnostics v_changed = row_count;
  return v_changed > 0;
end;
$$;

/* 고객이 시간과 장소를 고친다. p_all: 함께 예약한 메이트 모두에게 같게 */
create function public.customer_set_reservation_info(p_id uuid, p_start time, p_region text, p_venue text, p_all boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  r public.product_reservations;
  o record;
  n integer := 0;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status not in ('requested', 'awaiting_payment', 'accepted') then raise exception '끝난 예약은 고칠 수 없습니다' using errcode = '22023'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 예약은 고칠 수 없습니다' using errcode = '22023'; end if;
  for o in
    select x.id, x.provider_id, x.product_title from public.product_reservations x
     where x.customer_id = v_user and x.status in ('requested', 'awaiting_payment', 'accepted') and x.event_day = r.event_day
       and (x.id = r.id or (coalesce(p_all, false) and exists (
             select 1 from public.product_order_items a join public.product_order_items b on b.order_id = a.order_id
              where a.reservation_id = r.id and b.reservation_id = x.id)))
     order by x.id for update
  loop
    if private.save_event_info(o.id, p_start, p_region, p_venue) then
      n := n + 1;
      perform private.notify(o.provider_id, 'reservation.info_changed', '고객이 행사 시간이나 장소를 고쳤습니다', '"' || left(o.product_title, 40) || '"', '/provider/reservations#r-' || o.id);
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.customer_set_reservation_info(uuid, time, text, text, boolean) from public, anon;
grant execute on function public.customer_set_reservation_info(uuid, time, text, text, boolean) to authenticated;

/* 내 예약의 시간과 장소. 메이트에게는 확정된 뒤에만, 행사 30일 뒤까지만 상세 장소를 보여 준다 */
create function public.my_reservation_info()
returns table (reservation_id uuid, start_time text, region text, venue text, venue_waiting boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, to_char(i.start_time, 'HH24:MI'), i.region,
         case when r.customer_id = auth.uid() or (r.status = 'accepted' and not private.contact_hidden(r.id, r.event_day)) then i.venue end,
         i.venue is not null and r.customer_id <> auth.uid() and r.status in ('requested', 'awaiting_payment')
    from public.reservation_event_info i join public.product_reservations r on r.id = i.reservation_id
   where auth.uid() in (r.customer_id, r.provider_id)
$$;
revoke all on function public.my_reservation_info() from public, anon;
grant execute on function public.my_reservation_info() to authenticated;

drop function public.customer_request_reservation(text, date, text[], text);
CREATE FUNCTION public.customer_request_reservation(p_slug text, p_day date, p_option_names text[] DEFAULT '{}'::text[], p_note text DEFAULT ''::text, p_start time without time zone DEFAULT NULL::time without time zone, p_region text DEFAULT NULL::text, p_venue text DEFAULT NULL::text)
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

  perform private.save_event_info(v_id, p_start, p_region, p_venue);
  perform private.notify(p.provider_id, 'reservation.requested', '새 예약 요청이 도착했어요',
                         '"' || left(v.title, 40) || '" ' || to_char(p_day, 'YYYY-MM-DD') || ' 요청', '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'reservation.request', 'product_reservation', v_id, jsonb_build_object('product_id', p.id, 'event_day', p_day));
  return v_id;
end;
$function$;
revoke all on function public.customer_request_reservation(text, date, text[], text, time, text, text) from public, anon;
grant execute on function public.customer_request_reservation(text, date, text[], text, time, text, text) to authenticated;

CREATE OR REPLACE FUNCTION public.customer_book_event_plan(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  e public.event_plans;
  v_order uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into e from public.event_plans where id = p_id and customer_id = v_user for update;
  if not found then raise exception '행사 구성을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if e.status <> 'open' then raise exception '이미 예약했거나 닫은 구성이에요' using errcode = '22023'; end if;
  perform private.check_plan_selection(e.selection, e.event_type_slug, e.event_day, e.region, e.categories, e.styles);
  v_order := public.customer_request_order(e.selection, e.event_day,
    btrim(left(concat_ws(E'\n', '지역: ' || e.region,
                    case when cardinality(e.styles) > 0 then '분위기: ' || array_to_string(e.styles, ', ') end, nullif(e.note, '')), 1000)));
  -- 지역과 장소를 예약마다 옮긴다. 상세 장소는 확정된 메이트에게만 보이므로 요청 내용에는 적지 않는다
  perform private.save_event_info(i.reservation_id, null, case when e.region <> '전국' then e.region end, e.venue)
     from public.product_order_items i where i.order_id = v_order;
  update public.event_plans set status = 'booked', order_id = v_order where id = e.id;
  return v_order;
end;
$function$;

-- ── 목록에 더하는 칸 ─────────────────────────────────────────
drop function public.my_reservations();
CREATE FUNCTION public.my_reservations()
 RETURNS TABLE(id uuid, product_slug text, product_title text, provider_name text, event_day date, status text, selected_options jsonb, starting_price integer, customer_note text, provider_note text, requested_at timestamp with time zone, responded_at timestamp with time zone, answer_due_at timestamp with time zone, expired_at timestamp with time zone, provider_slug text, category_slug text, event_type_slug text, regions text[], price_agreed boolean, ended_by text, end_code text, leaving_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.id, p.slug, r.product_title, pp.display_name, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at,
         case when r.status = 'requested' and public.answer_deadline_on() then private.answer_deadline(r.answer_due_at, r.event_day) end, r.expired_at,
         pp.slug, p.category_slug, v.event_type_slug, v.regions,
         r.price_agreed_at is not null, r.ended_by, r.end_code,
         case when r.status in ('accepted', 'awaiting_payment') and r.event_day >= (now() at time zone 'Asia/Seoul')::date then (select w.due_at from public.provider_withdrawals w where w.user_id = r.provider_id) end
    from public.product_reservations r
    join public.products p on p.id = r.product_id
    join public.product_versions v on v.id = r.version_id
    join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.customer_id = auth.uid()
   order by (r.status = 'requested') desc, r.event_day desc, r.requested_at desc
   limit 100
$function$;
revoke all on function public.my_reservations() from public, anon;
grant execute on function public.my_reservations() to authenticated;

drop function public.provider_reservations(text);
CREATE FUNCTION public.provider_reservations(p_status text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, product_id uuid, product_title text, customer_nickname text, event_day date, status text, selected_options jsonb, starting_price integer, customer_note text, provider_note text, requested_at timestamp with time zone, responded_at timestamp with time zone, is_past boolean, answer_due_at timestamp with time zone, expired_at timestamp with time zone, price_agreed boolean, ended_by text, end_note text, consult boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.id, r.product_id, r.product_title, c.nickname, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at,
         r.event_day < (now() at time zone 'Asia/Seoul')::date,
         case when r.status = 'requested' and public.answer_deadline_on() then private.answer_deadline(r.answer_due_at, r.event_day) end, r.expired_at,
         r.price_agreed_at is not null, r.ended_by, r.end_note, v.price_type = 'consult'
    from public.product_reservations r
    join public.product_versions v on v.id = r.version_id
    join public.profiles c on c.id = r.customer_id
   where r.provider_id = auth.uid() and (p_status is null or r.status = p_status)
   order by (r.status = 'requested') desc,
            (r.event_day >= (now() at time zone 'Asia/Seoul')::date) desc,
            case when r.event_day >= (now() at time zone 'Asia/Seoul')::date then r.event_day end asc,
            r.event_day desc, r.requested_at
   limit 200
$function$;
revoke all on function public.provider_reservations(text) from public, anon;
grant execute on function public.provider_reservations(text) to authenticated;

drop function public.admin_list_product_reservations(text);
CREATE FUNCTION public.admin_list_product_reservations(p_status text DEFAULT NULL::text)
 RETURNS TABLE(reservation_id uuid, product_title text, event_day date, status text, customer_nickname text, provider_name text, requested_at timestamp with time zone, responded_at timestamp with time zone, open_disputes bigint, price_agreed boolean, ended_by text, end_note text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select r.id, r.product_title, r.event_day, r.status, c.nickname, pp.display_name, r.requested_at, r.responded_at,
           (select count(*) from public.product_disputes d where d.reservation_id = r.id and d.status in ('open', 'in_review')),
           r.price_agreed_at is not null, r.ended_by, r.end_note
      from public.product_reservations r
      join public.profiles c on c.id = r.customer_id
      join public.provider_profiles pp on pp.user_id = r.provider_id
     where p_status is null or r.status = p_status
     order by r.requested_at desc
     limit 200;
end;
$function$;
revoke all on function public.admin_list_product_reservations(text) from public, anon;
grant execute on function public.admin_list_product_reservations(text) to authenticated;

CREATE OR REPLACE FUNCTION public.reservation_chat(p_reservation_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('reservation_id', r.id, 'product_title', r.product_title, 'event_day', r.event_day, 'status', r.status, 'price_agreed', r.price_agreed_at is not null,
      'i_am', case when r.customer_id = auth.uid() then 'customer' else 'provider' end,
      'other_name', case when r.customer_id = auth.uid() then pp.display_name else c.nickname end,
      'can_send', r.status in ('requested', 'awaiting_payment', 'accepted'),
      'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'at', m.created_at) order by m.id)
                              from (select * from public.reservation_messages where reservation_id = r.id order by id desc limit 200) m), '[]'::jsonb))
    from public.product_reservations r join public.profiles c on c.id = r.customer_id join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.id = p_reservation_id and auth.uid() in (r.customer_id, r.provider_id)
$function$;

-- ── 탈퇴 ─────────────────────────────────────────────────────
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
    delete from public.reservation_event_info i using public.product_reservations x where x.id = i.reservation_id and x.customer_id = new.id; -- 행사 장소는 개인정보다
    update public.product_reservations set status = 'cancelled', ended_by = 'customer', responded_at = now()
     where customer_id = new.id and status = 'requested';
    update public.product_reservations set status = 'declined', ended_by = 'provider', provider_note = '메이트가 탈퇴했어요', responded_at = now()
     where provider_id = new.id and status = 'requested';
    -- 앞으로 있을 확정 예약: 취소하고 상대방에게 알린다
    for r in
      select id, product_id, customer_id, provider_id, product_title, event_day from public.product_reservations
       where status in ('accepted', 'awaiting_payment') and event_day >= v_today and (customer_id = new.id or provider_id = new.id)
       order by event_day
       for update
    loop
      update public.product_reservations
         set status = 'cancelled', responded_at = now(), ended_by = case when r.provider_id = new.id then 'provider' else 'customer' end,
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

create function private.provider_remaining(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.product_reservations
   where provider_id = p_user and status in ('awaiting_payment', 'accepted') and event_day >= (now() at time zone 'Asia/Seoul')::date
$$;

/* 탈퇴를 마친다: 개인정보를 지우고, 남은 예약은 취소하고 상대방에게 알린다 */
create function private.finish_withdrawal(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- 개인정보 삭제·익명화
  update public.profiles
     set nickname = '탈퇴회원 ' || substr(replace(p_user::text, '-', ''), 1, 10), bio = null, avatar_url = null, status = 'withdrawn'
   where id = p_user;
  update public.profile_private
     set phone = null, birth_year = null, interests = '{}', adult_verified_at = null
   where user_id = p_user;
  delete from public.user_roles where user_id = p_user and role in ('host', 'admin');
  delete from public.notifications where user_id = p_user;

  -- 로그인 정보 삭제·차단 (이메일 익명화로 같은 이메일 재가입 가능)
  update auth.users
     set email = 'withdrawn+' || replace(p_user::text, '-', '') || '@deleted.invalid',
         phone = null, raw_user_meta_data = '{}'::jsonb, encrypted_password = '',
         banned_until = 'infinity'::timestamptz
   where id = p_user;
  delete from auth.identities where user_id = p_user;
  delete from auth.mfa_factors where user_id = p_user;
  delete from auth.sessions where user_id = p_user;

  delete from public.provider_withdrawals where user_id = p_user;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, reason)
  values (p_user, 'system', 'member.withdraw', 'member', p_user, p_reason);
end;
$$;

/* 탈퇴를 신청하거나 거두면 남은 예약의 고객에게 바로 알린다 (Q11). 신청만으로는 예약이 취소되지 않는다 */
create function private.notify_leaving(p_user uuid, p_due timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_due date := (p_due at time zone 'Asia/Seoul')::date;
  r record;
begin
  for r in select id, customer_id, product_title, event_day from public.product_reservations
            where provider_id = p_user and status in ('awaiting_payment', 'accepted') and event_day >= (now() at time zone 'Asia/Seoul')::date order by event_day
  loop
    if p_due is null then
      perform private.notify(r.customer_id, 'reservation.mate_staying', '메이트가 활동을 계속합니다',
        '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 탈퇴 신청을 거두어 예약이 그대로 유지됩니다.', '/me/reservations#r-' || r.id);
    else
      perform private.notify(r.customer_id, 'reservation.mate_leaving', '메이트가 활동을 마칠 예정입니다',
        '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 아직 취소된 것은 아닙니다. ' ||
        case when r.event_day < v_due then '행사가 활동 종료 전이라 예정대로 진행할 수 있습니다.'
             else to_char(v_due, 'FMMM"월" FMDD"일"') || '까지 예약이 취소될 수 있습니다. 같은 날짜의 다른 메이트를 미리 찾아보세요.' end, '/me/reservations#r-' || r.id);
    end if;
  end loop;
end;
$$;

/* 탈퇴 신청. 메이트에게 남은 예약이 있으면 새 예약만 바로 막고 정리할 시간을 준다 (돌려주는 값: withdrawn | scheduled) */
drop function public.withdraw_my_account();
create function public.withdraw_my_account() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_left integer;
  o record;
begin
  if v_user is null or not exists (select 1 from public.profiles where id = v_user and status <> 'withdrawn') then
    raise exception '로그인이 필요합니다' using errcode = '42501', hint = 'login_required';
  end if;
  if exists (select 1 from public.user_roles where user_id = v_user and role = 'admin')
     and (select count(*) from public.user_roles where role = 'admin') = 1 then
    raise exception '마지막 관리자는 탈퇴할 수 없습니다' using errcode = 'P0001', hint = 'last_admin';
  end if;
  perform 1 from public.products where provider_id = v_user order by id for update; -- 같은 때 들어온 확정과 겹치지 않게 한다
  v_left := private.provider_remaining(v_user);
  if v_left = 0 then
    perform private.finish_withdrawal(v_user, '본인 탈퇴');
    return 'withdrawn';
  end if;
  insert into public.provider_withdrawals (user_id) values (v_user) on conflict do nothing;
  if not found then return 'scheduled'; end if;
  for o in select id, customer_id, product_title, event_day from public.product_reservations
            where provider_id = v_user and status = 'requested' order by requested_at for update
  loop
    update public.product_reservations set status = 'declined', provider_note = '메이트가 활동을 마치게 되어 예약을 받을 수 없습니다', ended_by = 'provider', end_code = 'other', responded_at = now() where id = o.id;
    perform private.notify(o.customer_id, 'reservation.declined', '예약 요청이 거절되었습니다',
      '"' || left(o.product_title, 40) || '" — 메이트가 활동을 마치게 되어 예약을 받을 수 없습니다.', '/me/reservations#r-' || o.id);
  end loop;
  perform private.notify_leaving(v_user, (select due_at from public.provider_withdrawals where user_id = v_user));
  perform private.notify_admins('admin.provider_leaving', '예약이 남은 메이트가 탈퇴를 신청했습니다', '남은 예약 ' || v_left || '건', '/admin/reservations?status=accepted');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason)
  values (v_user, 'member', 'member.withdraw_request', 'member', v_user, jsonb_build_object('remaining', v_left), '본인 탈퇴 신청');
  return 'scheduled';
end;
$$;
revoke all on function public.withdraw_my_account() from public, anon;
grant execute on function public.withdraw_my_account() to authenticated;

create function public.cancel_my_withdrawal() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  delete from public.provider_withdrawals where user_id = auth.uid();
  if not found then raise exception '진행 중인 탈퇴 신청이 없습니다' using errcode = 'P0002'; end if;
  perform private.notify_leaving(auth.uid(), null);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id)
  values (auth.uid(), 'member', 'member.withdraw_undo', 'member', auth.uid());
end;
$$;
revoke all on function public.cancel_my_withdrawal() from public, anon;
grant execute on function public.cancel_my_withdrawal() to authenticated;

create function public.my_withdrawal() returns table (requested_at timestamptz, due_at timestamptz, remaining integer)
language sql stable security definer set search_path = '' as $$
  select w.requested_at, w.due_at, private.provider_remaining(w.user_id) from public.provider_withdrawals w where w.user_id = auth.uid()
$$;
revoke all on function public.my_withdrawal() from public, anon;
grant execute on function public.my_withdrawal() to authenticated;

/* 하루 한 번: 남은 예약이 없거나 기한이 된 탈퇴를 마친다 */
create function private.finish_due_withdrawals() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  w record;
  n integer := 0;
  v_left integer;
begin
  for w in select user_id, due_at from public.provider_withdrawals order by requested_at for update skip locked loop
    v_left := private.provider_remaining(w.user_id);
    if v_left > 0 and w.due_at > now() then continue; end if;
    if v_left > 0 then
      perform private.notify_admins('admin.provider_left', '메이트가 탈퇴해 확정 예약이 취소되었습니다', '취소된 예약 ' || v_left || '건. 고객에게 연락이 필요한지 확인해 주세요', '/admin/reservations?status=cancelled');
    end if;
    perform private.finish_withdrawal(w.user_id, '본인 탈퇴 (예약 정리 뒤)');
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('roundi-finish-withdrawals', '10 18 * * *', 'select private.finish_due_withdrawals()');
  end if;
end $$;

-- 새로 만든 안쪽 함수는 밖에서 부를 수 없다
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'private' and p.proname in ('reservation_actor', 'set_reservation_end', 'log_reservation_status', 'is_leaving', 'provider_in_standing', 'price_due',
                  'hold_reservation', 'save_event_info', 'provider_remaining', 'notify_leaving', 'finish_withdrawal', 'finish_due_withdrawals')
  loop execute format('revoke all on function %s from public, anon, authenticated', f.sig); end loop;
end $$;
