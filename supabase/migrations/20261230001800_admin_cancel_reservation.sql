-- 운영팀의 확정 예약 취소 (사업자 중지·분쟁 처리 등). 날짜를 다시 열고 양쪽에 알리며 감사 기록을 남긴다. 환불·정산은 하지 않는다.
create function public.admin_cancel_reservation(p_reservation_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  on conflict (product_id, day) do update set state = 'open';
  perform private.notify(r.customer_id, 'reservation.admin_cancelled', '운영팀이 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  perform private.notify(r.provider_id, 'reservation.admin_cancelled', '운영팀이 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'reservation.admin_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$$;
revoke all on function public.admin_cancel_reservation(uuid, text) from public, anon;
grant execute on function public.admin_cancel_reservation(uuid, text) to authenticated;
