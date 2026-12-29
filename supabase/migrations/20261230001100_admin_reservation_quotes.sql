-- 운영 예약 조회용: 예약별 최근 금액 제안/합의 상태 (읽기 전용, 관리자 2단계 인증만). 신규 함수 1개만 추가.
create function public.admin_list_reservation_quotes()
returns table (reservation_id uuid, amount integer, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select distinct on (q.reservation_id) q.reservation_id, q.amount, q.status
      from public.reservation_quotes q
     where q.status <> 'withdrawn'
     order by q.reservation_id, q.created_at desc;
end;
$$;
revoke all on function public.admin_list_reservation_quotes() from public, anon;
grant execute on function public.admin_list_reservation_quotes() to authenticated;
