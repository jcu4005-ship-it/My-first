-- 결제·정산 준비 구조 (실제 결제·환불·정산은 실행하지 않는다 — 법무·세무·PG 검토 후 별도 승인).
-- 합의된 최종 금액(reservation_quotes.accepted)을 기준으로 "예상" 수수료·사업자 지급액을 계산해 기록만 한다.
-- 신규 테이블 2개 + 신규 함수/트리거만 추가. 기존 모임 결제·정산 표는 건드리지 않는다.

-- 1. 중개 수수료 설정 (한 줄). 기본값은 임시 기본 정책(10%)이며 대표가 확정하기 전까지 "예상"에만 쓰인다.
create table public.platform_fee_settings (
  id boolean primary key default true check (id),
  fee_bps integer not null default 1000 check (fee_bps between 0 and 3000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.platform_fee_settings (id) values (true);
alter table public.platform_fee_settings enable row level security;
revoke all on public.platform_fee_settings from public, anon, authenticated;

-- 2. 예약별 결제 계획(초안): 금액 합의 시 자동 생성, 예약이 취소되면 취소 처리. 결제 연동 시 이 행을 기준으로 청구한다.
create table public.reservation_payment_plans (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.product_reservations (id) on delete restrict,
  quote_id uuid not null unique references public.reservation_quotes (id) on delete restrict,
  gross_amount integer not null check (gross_amount > 0),
  fee_bps integer not null check (fee_bps between 0 and 3000),
  fee_amount integer not null check (fee_amount >= 0),
  provider_payout integer not null check (provider_payout >= 0),
  status text not null default 'draft' check (status in ('draft', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fee_amount + provider_payout = gross_amount)
);
create trigger reservation_payment_plans_set_updated_at before update on public.reservation_payment_plans
  for each row execute function private.set_updated_at();
alter table public.reservation_payment_plans enable row level security;
revoke all on public.reservation_payment_plans from public, anon, authenticated;
create trigger reservation_payment_plans_no_delete before delete on public.reservation_payment_plans
  for each row execute function private.block_mutation();

create function private.guard_payment_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.reservation_id, new.quote_id, new.gross_amount, new.fee_bps, new.fee_amount, new.provider_payout, new.created_at)
     is distinct from (old.reservation_id, old.quote_id, old.gross_amount, old.fee_bps, old.fee_amount, old.provider_payout, old.created_at) then
    raise exception '결제 계획의 금액은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (old.status = 'draft' and new.status = 'cancelled') then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_payment_plan() from public, anon, authenticated;
create trigger reservation_payment_plans_guard before update on public.reservation_payment_plans
  for each row execute function private.guard_payment_plan();

-- 3. 금액 합의 시 계획 생성
create function private.create_payment_plan_on_quote_accept()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bps integer;
  v_fee integer;
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    select fee_bps into v_bps from public.platform_fee_settings where id;
    v_fee := floor(new.amount::numeric * v_bps / 10000)::integer;
    insert into public.reservation_payment_plans (reservation_id, quote_id, gross_amount, fee_bps, fee_amount, provider_payout)
    values (new.reservation_id, new.id, new.amount, v_bps, v_fee, new.amount - v_fee);
  end if;
  return new;
end;
$$;
revoke all on function private.create_payment_plan_on_quote_accept() from public, anon, authenticated;
create trigger reservation_quotes_create_payment_plan after update of status on public.reservation_quotes
  for each row execute function private.create_payment_plan_on_quote_accept();

-- 4. 예약이 취소되면 계획도 취소 (환불 금액 계산·처리는 정책 확정 후)
create function private.cancel_payment_plan_on_reservation_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.reservation_payment_plans set status = 'cancelled' where reservation_id = new.id and status = 'draft';
  end if;
  return new;
end;
$$;
revoke all on function private.cancel_payment_plan_on_reservation_cancel() from public, anon, authenticated;
create trigger product_reservations_cancel_payment_plan after update of status on public.product_reservations
  for each row execute function private.cancel_payment_plan_on_reservation_cancel();

-- 5. 조회: 사업자(본인 예상 정산), 운영(전체 + 수수료 설정 변경)
create function public.provider_my_payment_plans()
returns table (reservation_id uuid, product_title text, event_day date, gross_amount integer, fee_bps integer, fee_amount integer, provider_payout integer, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.reservation_id, r.product_title, r.event_day, p.gross_amount, p.fee_bps, p.fee_amount, p.provider_payout, p.status
    from public.reservation_payment_plans p join public.product_reservations r on r.id = p.reservation_id
   where r.provider_id = auth.uid()
   order by r.event_day desc limit 200
$$;

create function public.admin_payment_overview()
returns table (fee_bps integer, plans_draft bigint, gross_draft bigint, fee_draft bigint, payout_draft bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    select (select s.fee_bps from public.platform_fee_settings s where s.id),
           count(*), coalesce(sum(p.gross_amount), 0)::bigint, coalesce(sum(p.fee_amount), 0)::bigint, coalesce(sum(p.provider_payout), 0)::bigint
      from public.reservation_payment_plans p where p.status = 'draft';
end;
$$;

create function public.admin_set_platform_fee_bps(p_fee_bps integer, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old integer;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if p_fee_bps is null or p_fee_bps < 0 or p_fee_bps > 3000 then raise exception '수수료는 0~30%% 사이로 입력해 주세요' using errcode = '22023'; end if;
  if char_length(v_reason) < 2 then raise exception '변경 사유를 입력하세요' using errcode = '22023'; end if;
  select fee_bps into v_old from public.platform_fee_settings where id for update;
  update public.platform_fee_settings set fee_bps = p_fee_bps, updated_by = auth.uid(), updated_at = now() where id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'platform_fee.set', 'platform_fee_settings', null, jsonb_build_object('fee_bps', v_old), jsonb_build_object('fee_bps', p_fee_bps), v_reason);
end;
$$;

revoke all on function public.provider_my_payment_plans() from public, anon;
grant execute on function public.provider_my_payment_plans() to authenticated;
revoke all on function public.admin_payment_overview() from public, anon;
grant execute on function public.admin_payment_overview() to authenticated;
revoke all on function public.admin_set_platform_fee_bps(integer, text) from public, anon;
grant execute on function public.admin_set_platform_fee_bps(integer, text) to authenticated;
