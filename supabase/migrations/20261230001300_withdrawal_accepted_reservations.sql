-- 회원 탈퇴 시 앞으로 있을 확정 예약도 정리: 상대방에게 알리고 날짜를 다시 연다 (기존 대기 요청 정리 규칙은 그대로)
create or replace function private.on_member_withdrawn_reservations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r record;
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.product_reservations set status = 'cancelled', responded_at = now()
     where customer_id = new.id and status = 'requested';
    update public.product_reservations set status = 'declined', provider_note = '사업자가 탈퇴했어요', responded_at = now()
     where provider_id = new.id and status = 'requested';
    -- 앞으로 있을 확정 예약: 취소하고 상대방에게 알린다
    for r in
      select id, product_id, customer_id, provider_id, product_title, event_day from public.product_reservations
       where status = 'accepted' and event_day >= v_today and (customer_id = new.id or provider_id = new.id)
       order by event_day
       for update
    loop
      update public.product_reservations
         set status = 'cancelled', responded_at = now(),
             provider_note = case when r.provider_id = new.id then '사업자가 탈퇴해 예약이 취소되었어요' else provider_note end
       where id = r.id;
      update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
      update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
      insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
      on conflict (product_id, day) do update set state = 'open';
      if r.customer_id = new.id then
        perform private.notify(r.provider_id, 'reservation.cancelled_by_withdrawal', '고객이 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
      else
        perform private.notify(r.customer_id, 'reservation.cancelled_by_withdrawal', '사업자가 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
      end if;
    end loop;
  end if;
  return new;
end;
$$;
