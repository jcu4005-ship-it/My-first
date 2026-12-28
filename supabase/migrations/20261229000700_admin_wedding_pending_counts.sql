-- 운영 대시보드용: 처리해야 할 웨딩 커머스 건수 (심사 대기 상품, 입점 심사 대기, 진행 중 분쟁)
-- 신규 함수 1개만 추가한다. 관리자(2단계 인증)만 호출할 수 있다.
create function public.admin_wedding_pending_counts()
returns table (products_pending bigint, provider_applications_pending bigint, disputes_pending bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query select
    (select count(*) from public.product_versions where status = 'submitted'),
    (select count(*) from public.provider_applications where status in ('submitted', 'reviewing')),
    (select count(*) from public.product_disputes where status in ('open', 'in_review'));
end;
$$;
revoke all on function public.admin_wedding_pending_counts() from public, anon;
grant execute on function public.admin_wedding_pending_counts() to authenticated;
