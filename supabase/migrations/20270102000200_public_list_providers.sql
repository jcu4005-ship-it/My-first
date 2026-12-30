-- 고객용 전문가 목록: 분야(사회자·사진작가·축가·플래너 등)를 누르면 입점 확인된 전문가 프로필이 모여 보인다.
-- 입점 확인(provider_is_listable)된 사업자만, 연락처·사업자번호 등 비공개 정보는 포함하지 않는다. 신규 함수 1개만 추가.
create function public.public_list_providers(p_category text default null, p_region text default null, p_limit int default 24, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 24), 1), 48);
  v_offset int := least(greatest(coalesce(p_offset, 0), 0), 2000);
begin
  if p_category is not null and p_category !~ '^[a-z0-9_-]{1,40}$' then return '[]'::jsonb; end if;
  if p_region is not null and char_length(p_region) > 20 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.ord1 desc, x.ord2 desc)
      from (
        select jsonb_build_object(
                 'slug', pp.slug, 'name', pp.display_name, 'headline', pp.headline,
                 'category_slug', pp.category_slug,
                 'category_name', (select c.name from public.provider_categories c where c.slug = pp.category_slug),
                 'regions', to_jsonb(pp.regions),
                 'cover', (select i.url from public.provider_portfolio_items i where i.provider_id = pp.user_id and i.kind = 'photo' order by i.sort_order, i.created_at limit 1),
                 'starting_price', (select min(v.starting_price) from public.products p
                                      join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                     where p.provider_id = pp.user_id and p.status = 'active'),
                 'review_count', (select count(*) from public.product_reviews r where r.provider_id = pp.user_id and not r.is_hidden),
                 'avg', (select round(avg(r.rating)::numeric, 1) from public.product_reviews r where r.provider_id = pp.user_id and not r.is_hidden)
               ) as j,
               (select count(*) from public.product_reviews r where r.provider_id = pp.user_id and not r.is_hidden) as ord1,
               extract(epoch from pp.created_at) as ord2
          from public.provider_profiles pp
         where private.provider_is_listable(pp.user_id)
           and (p_category is null or pp.category_slug = p_category)
           and (p_region is null or p_region = any (pp.regions))
         order by 2 desc, 3 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.public_list_providers(text, text, int, int) from public;
grant execute on function public.public_list_providers(text, text, int, int) to anon, authenticated;
