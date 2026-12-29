-- 남용 방지: 한 고객이 동시에 응답 대기 중인 예약 요청은 20건까지 (신규 트리거만 추가)
create function private.limit_open_reservation_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'requested'
     and (select count(*) from public.product_reservations where customer_id = new.customer_id and status = 'requested') >= 20 then
    raise exception '응답을 기다리는 요청이 너무 많아요 (최대 20건). 기존 요청에 답이 온 뒤 다시 요청해 주세요' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_open_reservation_requests() from public, anon, authenticated;
create trigger product_reservations_limit_open before insert on public.product_reservations
  for each row execute function private.limit_open_reservation_requests();
