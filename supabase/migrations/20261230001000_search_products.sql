-- 상품 검색: 상품명·한 줄 소개·사업자 이름에서 검색어를 찾는다 (공개 조건은 목록 함수와 동일). 신규 함수 1개만 추가.
create function public.public_search_products(
  p_query text default null, p_category text default null, p_event_type text default null, p_region text default null,
  p_sort text default 'recent', p_limit integer default 24, p_offset integer default 0
)
returns table (
  slug text, title text, summary text, category_slug text, category_name text,
  event_type_slug text, event_type_name text, regions text[], starting_price integer,
  cover_path text, provider_slug text, provider_name text, published_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.event_type_slug, et.name, v.regions,
         v.starting_price, ph.storage_path, pp.slug, pp.display_name, v.reviewed_at
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and (p_category is null or p.category_slug = p_category)
     and (p_event_type is null or v.event_type_slug = p_event_type)
     and (p_region is null or p_region = any (v.regions))
     and (nullif(btrim(p_query), '') is null
          or v.title ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or v.summary ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or pp.display_name ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%')
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
revoke all on function public.public_search_products(text, text, text, text, text, integer, integer) from public;
grant execute on function public.public_search_products(text, text, text, text, text, integer, integer) to anon, authenticated;
