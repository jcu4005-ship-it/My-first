-- 사업자 활동이 중지되면 앞으로 있을 확정 예약의 고객에게 알림 (예약 자체는 운영팀이 확인해 처리). 신규 트리거 함수만 추가.
create function private.notify_customers_on_provider_suspended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if new.status = 'suspended' and old.status is distinct from 'suspended' then
    for r in
      select distinct customer_id, product_title, event_day from public.product_reservations
       where provider_id = new.user_id and status = 'accepted' and event_day >= (now() at time zone 'Asia/Seoul')::date
    loop
      perform private.notify(r.customer_id, 'reservation.provider_suspended', '예약한 사업자의 활동이 중지되었어요',
        '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 운영팀이 예약을 확인하고 안내드려요.', '/me/reservations');
    end loop;
    perform private.notify_admins('admin.provider_suspended_with_reservations', '활동 중지된 사업자의 확정 예약을 확인해 주세요',
      new.display_name, '/admin/reservations?status=accepted');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_customers_on_provider_suspended() from public, anon, authenticated;
create trigger provider_profiles_notify_customers_on_suspend after update of status on public.provider_profiles
  for each row execute function private.notify_customers_on_provider_suspended();
