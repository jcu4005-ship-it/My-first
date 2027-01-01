-- 날짜 변경으로 하루 예약이 모두 차면 그날 기다리던 요청을 자동으로 거절한다 (D-074)
-- 하루 예약 가능 수와 예약 순서 규칙은 바꾸지 않는다. 이미 확정된 예약만 센다
--   (결제를 기다리는 예약 때문에 찬 날은 취소될 수 있으므로 거절하지 않는다. 결제되면 기존 방식대로 거절된다)

create function private.mate_day_confirmed_full(p_user uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) >= coalesce((select pp.daily_capacity from public.provider_profiles pp where pp.user_id = p_user), 1)
    from public.product_reservations r
   where r.status = 'accepted' and r.event_day = p_day
     and (r.provider_id = p_user
          or r.product_id in (select t.product_id from public.product_team_members t where t.member_id = p_user and t.status = 'accepted'))
$$;
revoke all on function private.mate_day_confirmed_full(uuid, date) from public, anon, authenticated;

create function private.decline_waiting_after_reschedule()
returns trigger language plpgsql security definer set search_path = '' as $$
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
    update public.product_reservations set status = 'declined', provider_note = '다른 예약의 날짜가 바뀌면서 이 날짜가 마감되었어요', responded_at = now() where id = o.id;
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
$$;
revoke all on function private.decline_waiting_after_reschedule() from public, anon, authenticated;
create trigger product_reservations_reschedule_decline after update of event_day on public.product_reservations
  for each row when (old.event_day is distinct from new.event_day and new.status = 'accepted')
  execute function private.decline_waiting_after_reschedule();

-- 마감되는 순간에 들어온 새 요청이 답 없이 남지 않도록, 같은 날의 확정 처리와 차례를 맞춘 뒤 한 번 더 확인한다
create function private.guard_request_day()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_product_day(new.product_id, new.event_day);
  if private.product_day_full(new.product_id, new.event_day) then
    raise exception '방금 마감된 날짜예요. 다른 날짜를 골라 주세요' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_request_day() from public, anon, authenticated;
create trigger product_reservations_guard_request_day before insert on public.product_reservations
  for each row when (new.status = 'requested') execute function private.guard_request_day();
