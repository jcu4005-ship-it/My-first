-- 행사 전날 알림: 내일(KST) 행사가 있는 확정 예약의 고객·사업자에게 한 번씩 알린다 (중복 방지 표 포함)
create table public.reservation_reminders (
  reservation_id uuid not null references public.product_reservations (id) on delete cascade,
  event_day date not null,
  sent_at timestamptz not null default now(),
  primary key (reservation_id, event_day)
);
alter table public.reservation_reminders enable row level security;
revoke all on public.reservation_reminders from public, anon, authenticated;

create function private.send_event_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tomorrow date := (now() at time zone 'Asia/Seoul')::date + 1;
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, provider_id, product_title, event_day from public.product_reservations
     where status = 'accepted' and event_day = v_tomorrow
     order by id
  loop
    begin
      insert into public.reservation_reminders (reservation_id, event_day) values (r.id, r.event_day);
    exception when unique_violation then
      continue; -- 이미 보냄 (날짜 변경 후 새 날짜 전날에는 다시 보낸다)
    end;
    perform private.notify(r.customer_id, 'reservation.reminder', '내일 행사가 있어요', '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
    perform private.notify(r.provider_id, 'reservation.reminder', '내일 행사가 있어요', '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.send_event_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'roundi-event-reminders') then
      perform cron.unschedule('roundi-event-reminders');
    end if;
    -- 매일 18:05 KST (09:05 UTC)
    perform cron.schedule('roundi-event-reminders', '5 9 * * *', 'select private.send_event_reminders()');
  end if;
end;
$$;
