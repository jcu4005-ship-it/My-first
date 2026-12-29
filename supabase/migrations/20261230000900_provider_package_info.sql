-- 사업자 화면용: 받은 예약이 패키지(여러 사업자 묶음 요청)에 속하는지와 구성 개수만 알려 준다 (다른 사업자 정보는 노출하지 않음)
create function public.provider_reservation_package_sizes()
returns table (reservation_id uuid, package_size integer)
language sql
stable
security definer
set search_path = ''
as $$
  select i.reservation_id, (select count(*)::int from public.product_order_items x where x.order_id = i.order_id)
    from public.product_order_items i
    join public.product_reservations r on r.id = i.reservation_id
   where r.provider_id = auth.uid()
$$;
revoke all on function public.provider_reservation_package_sizes() from public, anon;
grant execute on function public.provider_reservation_package_sizes() to authenticated;
