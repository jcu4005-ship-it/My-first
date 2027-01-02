-- 메이트나 운영팀이 취소한 확정 예약도 고객이 신고할 수 있다: 취소한 날부터 30일째 되는 날까지 (D-074)
-- 누가 취소했는지는 지워지지 않는 감사 기록으로 판단하므로 기존 예약에도 그대로 적용된다

-- 신고할 수 있는 마지막 날. 대상이 아니면 null (고객이 요청해서 취소된 예약, 확정 전에 취소된 예약은 대상이 아니다)
create function private.cancelled_dispute_until(p_reservation uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (x.at at time zone 'Asia/Seoul')::date + 30
    from public.product_reservations r
    cross join lateral (
      select coalesce(
        (select max(a.created_at) from public.audit_logs a
          where a.target_type = 'product_reservation' and a.target_id = r.id
            and a.action in ('reservation.provider_cancel', 'reservation.admin_cancel') and a.before ->> 'status' = 'accepted'),
        -- 메이트가 탈퇴해 취소된 예약 (결제를 기다리던 예약은 확정이 아니므로 뺀다)
        (select r.responded_at from public.profiles p
          where p.id = r.provider_id and p.status = 'withdrawn' and r.provider_note = '메이트가 탈퇴해 예약이 취소되었어요'
            and (r.payment_due_at is null or exists (select 1 from public.reservation_payments y where y.reservation_id = r.id)))) as at) x
   where r.id = p_reservation and r.status = 'cancelled' and x.at is not null
$$;
revoke all on function private.cancelled_dispute_until(uuid) from public, anon, authenticated;

create function public.my_dispute_windows()
returns table (reservation_id uuid, until date, is_open boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, u.until, u.until >= (now() at time zone 'Asia/Seoul')::date
    from public.product_reservations r cross join lateral (select private.cancelled_dispute_until(r.id) as until) u
   where r.customer_id = auth.uid() and r.status = 'cancelled' and u.until is not null
$$;
revoke all on function public.my_dispute_windows() from public, anon;
grant execute on function public.my_dispute_windows() to authenticated;

create or replace function public.open_reservation_dispute(p_reservation_id uuid, p_category text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  r public.product_reservations;
  v_role text;
  v_other uuid;
  v_until date;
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
  v_role := case when v_user = r.customer_id then 'customer' else 'provider' end;
  if r.status <> 'accepted' then
    v_until := case when v_role = 'customer' then private.cancelled_dispute_until(r.id) end;
    if v_until is null then raise exception '확정된 예약만 신고할 수 있어요' using errcode = '22023'; end if;
    if v_until < (now() at time zone 'Asia/Seoul')::date then raise exception '취소된 예약은 취소 후 30일까지만 신고할 수 있어요' using errcode = '22023'; end if;
  end if;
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
  values (v_user, 'member', 'dispute.open', 'product_dispute', v_id,
          jsonb_build_object('reservation_id', r.id, 'category', p_category, 'role', v_role, 'reservation_status', r.status));
  return v_id;
end;
$$;
