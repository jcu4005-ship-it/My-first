-- 응답 없는 예약 요청 자동 마감 (기본 정책: 요청 후 7일 무응답 또는 행사일 경과 → 거절 처리 + 고객 알림)
-- 상태 값은 늘리지 않고 declined로 처리하며, 사업자 메모에 사유를 남긴다. 신규 함수와 (pg_cron 사용 가능 시) 매시 작업만 추가한다.
create function private.expire_stale_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, product_title from public.product_reservations
     where status = 'requested' and (event_day < v_today or requested_at < now() - interval '7 days')
     order by requested_at
     for update skip locked
  loop
    update public.product_reservations
       set status = 'declined', provider_note = '응답 기간이 지나 자동으로 마감되었어요', responded_at = now()
     where id = r.id;
    perform private.notify(r.customer_id, 'reservation.expired', '예약 요청이 마감되었어요',
      '"' || left(r.product_title, 40) || '" — 사업자 응답이 없어 자동으로 마감되었어요. 다른 날짜나 상품으로 다시 요청해 보세요.', '/me/reservations');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.expire_stale_reservations() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'roundi-expire-stale-reservations') then
      perform cron.unschedule('roundi-expire-stale-reservations');
    end if;
    perform cron.schedule('roundi-expire-stale-reservations', '17 * * * *', 'select private.expire_stale_reservations()');
  end if;
end;
$$;
