-- 고객용: 특정 날짜에 예약을 받을 수 있는(열린) 공개 상품 목록 — 복수 사업자 패키지 요청 화면에서 사용
-- 신규 함수 1개만 추가한다.
create function public.public_list_products_open_on(p_day date, p_category text default null, p_limit integer default 30)
returns table (
  slug text, title text, summary text, category_slug text, category_name text,
  starting_price integer, cover_path text, provider_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.starting_price, ph.storage_path, pp.display_name
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p_day is not null
     and p_day >= (now() at time zone 'Asia/Seoul')::date
     and p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and exists (select 1 from public.product_availability a where a.product_id = p.id and a.day = p_day and a.state = 'open')
     and (p_category is null or p.category_slug = p_category)
   order by p.category_slug, v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 50)
$$;
revoke all on function public.public_list_products_open_on(date, text, integer) from public;
grant execute on function public.public_list_products_open_on(date, text, integer) to anon, authenticated;
