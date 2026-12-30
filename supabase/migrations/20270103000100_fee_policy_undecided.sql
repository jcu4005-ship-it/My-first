-- 수수료·정산 정책은 아직 정하지 않았다 (대표 결정 2026-12-29, docs/DECISION_LOG.md D-034).
-- 임시로 넣어 둔 10% 기본값을 없애고 "미정"(null)으로 되돌린다. 미정인 동안에는 합의 금액만 기록하고 수수료·지급액은 계산하지 않는다.
-- 기존 행은 지우지 않는다. 나중에 정책이 정해지면 admin_set_platform_fee_bps 로 값을 넣으면 그 뒤 합의되는 건부터 적용된다.

alter table public.platform_fee_settings alter column fee_bps drop not null, alter column fee_bps drop default;
update public.platform_fee_settings set fee_bps = null, updated_at = now() where id and updated_by is null; -- 관리자가 직접 정한 값이 있으면 건드리지 않는다
alter table public.reservation_payment_plans
  alter column fee_bps drop not null, alter column fee_amount drop not null, alter column provider_payout drop not null,
  add constraint reservation_payment_plans_fee_all_or_none check (num_nulls(fee_bps, fee_amount, provider_payout) in (0, 3));

create or replace function private.create_payment_plan_on_quote_accept()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_bps integer;
  v_fee integer;
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    select fee_bps into v_bps from public.platform_fee_settings where id;
    v_fee := floor(new.amount::numeric * v_bps / 10000)::integer; -- 미정(null)이면 수수료·지급액도 null
    insert into public.reservation_payment_plans (reservation_id, quote_id, gross_amount, fee_bps, fee_amount, provider_payout)
    values (new.reservation_id, new.id, new.amount, v_bps, v_fee, new.amount - v_fee);
  end if;
  return new;
end;
$$;

create or replace function public.admin_set_platform_fee_bps(p_fee_bps integer, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old integer;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if p_fee_bps is not null and p_fee_bps not between 0 and 3000 then raise exception '수수료는 0~30%% 사이로 입력해 주세요' using errcode = '22023'; end if;
  if char_length(v_reason) < 2 then raise exception '변경 사유를 입력하세요' using errcode = '22023'; end if;
  select fee_bps into v_old from public.platform_fee_settings where id for update;
  update public.platform_fee_settings set fee_bps = p_fee_bps, updated_by = auth.uid(), updated_at = now() where id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'platform_fee.set', 'platform_fee_settings', null, jsonb_build_object('fee_bps', v_old), jsonb_build_object('fee_bps', p_fee_bps), v_reason);
end;
$$;
