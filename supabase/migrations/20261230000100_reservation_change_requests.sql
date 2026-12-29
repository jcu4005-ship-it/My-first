-- 확정된 예약의 취소·날짜 변경 요청 (고객 요청 → 사업자 승인/거절)
-- 기본 정책(docs/OPEN_POLICIES.md): 확정 예약은 임의로 바꾸지 않고, 요청과 승인 절차를 거친다.
-- 환불은 처리하지 않는다(결제 연동 전). 신규 테이블 1개 + 신규 함수 + 예약 보호 트리거 함수 교체(날짜 변경 경로 추가)만 한다.

create table public.reservation_change_requests (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  requested_by uuid not null references public.profiles (id) on delete restrict,
  kind text not null check (kind in ('cancel', 'reschedule')),
  new_day date,
  reason text check (reason is null or char_length(reason) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  response_note text check (response_note is null or char_length(response_note) <= 500),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'reschedule') = (new_day is not null))
);
create unique index reservation_change_one_pending on public.reservation_change_requests (reservation_id) where status = 'pending';
create index reservation_change_requests_res_idx on public.reservation_change_requests (reservation_id, created_at desc);
create trigger reservation_change_requests_set_updated_at before update on public.reservation_change_requests
  for each row execute function private.set_updated_at();
alter table public.reservation_change_requests enable row level security;
revoke all on public.reservation_change_requests from public, anon, authenticated;
create trigger reservation_change_requests_no_delete before delete on public.reservation_change_requests
  for each row execute function private.block_mutation();

create function private.guard_reservation_change_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.reservation_id, new.requested_by, new.kind, new.new_day, new.reason, new.created_at)
     is distinct from (old.reservation_id, old.requested_by, old.kind, old.new_day, old.reason, old.created_at) then
    raise exception '접수한 요청 내용은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (old.status = 'pending' and new.status in ('approved', 'rejected', 'withdrawn')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_reservation_change_request() from public, anon, authenticated;
create trigger reservation_change_requests_guard before update on public.reservation_change_requests
  for each row execute function private.guard_reservation_change_request();

-- 예약 보호 트리거: 날짜는 승인된 변경 경로(트랜잭션 내부 표시)에서만 바뀐다. 나머지 규칙은 그대로.
create or replace function private.guard_product_reservation()
returns trigger
language plpgsql
set search_path = ''
as $$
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
  if new.status is distinct from old.status and not (
       (old.status = 'requested' and new.status in ('accepted', 'declined', 'cancelled'))
    or (old.status = 'accepted' and new.status = 'cancelled')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;

-- 1. 고객: 취소/변경 요청 ---------------------------------------------------------------------------
create function public.customer_request_reservation_change(p_reservation_id uuid, p_kind text, p_new_day date default null, p_reason text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
    if not exists (select 1 from public.product_availability where product_id = r.product_id and day = p_new_day and state = 'open') then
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
$$;

-- 2. 고객: 요청 철회 --------------------------------------------------------------------------------
create function public.customer_withdraw_reservation_change(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.reservation_change_requests;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into c from public.reservation_change_requests where id = p_request_id and requested_by = auth.uid() for update;
  if not found then raise exception '요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if c.status <> 'pending' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where id = c.id;
end;
$$;

-- 3. 사업자: 승인/거절 ------------------------------------------------------------------------------
create function public.provider_respond_reservation_change(p_request_id uuid, p_action text, p_note text default '')
returns text
language plpgsql
security definer
set search_path = ''
as $$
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
        on conflict (product_id, day) do update set state = 'open';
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
      update public.product_availability set state = 'closed' where product_id = r.product_id and day = c.new_day;
      if r.event_day >= v_today then
        insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
        on conflict (product_id, day) do update set state = 'open';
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
$$;

-- 4. 조회 ------------------------------------------------------------------------------------------
create function public.my_reservation_changes()
returns table (request_id uuid, reservation_id uuid, kind text, new_day date, reason text, status text, response_note text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.reservation_id, c.kind, c.new_day, c.reason, c.status, c.response_note, c.created_at
    from public.reservation_change_requests c
    join public.product_reservations r on r.id = c.reservation_id
   where r.customer_id = auth.uid()
   order by c.created_at desc
   limit 200
$$;
create function public.provider_reservation_changes()
returns table (request_id uuid, reservation_id uuid, product_title text, event_day date, customer_nickname text, kind text, new_day date, reason text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.reservation_id, r.product_title, r.event_day, cu.nickname, c.kind, c.new_day, c.reason, c.status, c.created_at
    from public.reservation_change_requests c
    join public.product_reservations r on r.id = c.reservation_id
    join public.profiles cu on cu.id = r.customer_id
   where r.provider_id = auth.uid() and c.status = 'pending'
   order by c.created_at
   limit 200
$$;

revoke all on function public.customer_request_reservation_change(uuid, text, date, text) from public, anon;
grant execute on function public.customer_request_reservation_change(uuid, text, date, text) to authenticated;
revoke all on function public.customer_withdraw_reservation_change(uuid) from public, anon;
grant execute on function public.customer_withdraw_reservation_change(uuid) to authenticated;
revoke all on function public.provider_respond_reservation_change(uuid, text, text) from public, anon;
grant execute on function public.provider_respond_reservation_change(uuid, text, text) to authenticated;
revoke all on function public.my_reservation_changes() from public, anon;
grant execute on function public.my_reservation_changes() to authenticated;
revoke all on function public.provider_reservation_changes() from public, anon;
grant execute on function public.provider_reservation_changes() to authenticated;
