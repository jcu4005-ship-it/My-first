-- 예약이 확정될 때 다른 메이트의 대기 요청이 잘못 거절되던 오류를 고친다 (D-075)
-- 원인: 같은 날 기다리는 모든 요청을 살펴, 다른 이유(결제 대기, 하루 가능 수를 줄임)로 찬 다른 메이트의 요청까지 거절했다
-- 바뀌는 것은 거절할 대상을 고르는 조건과 알림의 상품 이름뿐이다. 이미 저장된 예약과 요청은 바꾸지 않는다
--   1) 방금 확정된 예약의 메이트와 팀 구성원에게 온 요청만 (날짜 변경 쪽과 같은 기준)
--   2) 결제를 기다리는 예약은 세지 않는다. 결제되지 않으면 자리가 다시 나기 때문이다
--   3) 알림에는 확정된 남의 상품이 아니라 고객이 요청한 상품 이름을 적는다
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
    -- 이 예약의 메이트(팀 상품이면 구성원 포함)가 확정된 예약만으로 다 찼을 때, 그 메이트의 같은 날 대기 요청만 (다른 상품이라도) 먼저 요청한 순서로 거절
    for o in
      select w.id, w.customer_id, w.product_title from public.product_reservations w
       where w.event_day = r.event_day and w.status = 'requested' and w.id <> r.id
         and exists (select 1 from private.product_participants(w.product_id) u
                      where u in (select private.product_participants(r.product_id)) and private.mate_day_confirmed_full(u, r.event_day))
       order by w.requested_at, w.id for update of w
    loop
      update public.product_reservations set status = 'declined', provider_note = '같은 날 다른 예약이 확정되었어요', responded_at = now() where id = o.id;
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
