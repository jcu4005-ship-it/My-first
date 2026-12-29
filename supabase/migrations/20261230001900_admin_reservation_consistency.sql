-- 예약 상태와 일정(예약 가능 날짜)의 불일치를 찾아 보여 주는 점검 (읽기 전용, 자동 수정 없음)
create function public.admin_reservation_consistency()
returns table (kind text, reservation_id uuid, product_title text, event_day date)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    -- 확정됐는데 그 날짜가 열려 있음 (이중 예약 위험)
    select 'accepted_day_open'::text, r.id, r.product_title, r.event_day
      from public.product_reservations r
      join public.product_availability a on a.product_id = r.product_id and a.day = r.event_day
     where r.status = 'accepted' and a.state = 'open'
    union all
    -- 확정됐는데 일정 행이 없음
    select 'accepted_day_missing', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'accepted'
       and not exists (select 1 from public.product_availability a where a.product_id = r.product_id and a.day = r.event_day)
    union all
    -- 같은 상품·날짜에 확정이 2건 이상 (인덱스로 막혀 있어 0건이어야 함)
    select 'double_accepted', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'accepted'
       and (select count(*) from public.product_reservations x where x.product_id = r.product_id and x.event_day = r.event_day and x.status = 'accepted') > 1
    union all
    -- 답이 없는 오래된 대기 요청 (행사일이 지났는데 requested)
    select 'stale_requested', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'requested' and r.event_day < (now() at time zone 'Asia/Seoul')::date
    order by 4, 1;
end;
$$;
revoke all on function public.admin_reservation_consistency() from public, anon;
grant execute on function public.admin_reservation_consistency() to authenticated;
