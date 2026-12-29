-- 사업자가 확정 예약을 직접 취소(불가피한 사정): 사유 필수, 고객 알림, 날짜 다시 열림, 기록 남김.
-- 기본 정책: 사업자 취소는 허용하되 사유와 기록을 남기고, 반복되면 운영팀이 분쟁·회원 관리에서 확인한다. 환불 처리는 없다.
create function public.provider_cancel_reservation(p_reservation_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  on conflict (product_id, day) do update set state = 'open';
  perform private.notify(r.customer_id, 'reservation.provider_cancelled', '사업자가 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  perform private.notify_admins('admin.provider_cancelled', '사업자가 확정 예약을 취소했어요', left(r.product_title, 60), '/admin/reservations?status=cancelled');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (v_user, 'member', 'reservation.provider_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$$;
revoke all on function public.provider_cancel_reservation(uuid, text) from public, anon;
grant execute on function public.provider_cancel_reservation(uuid, text) to authenticated;
