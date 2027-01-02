-- 웨딩 홈의 "새로 입점한 메이트"(D-080)에 쓰는 입점 시각을 공개 메이트 목록에 더한다.
-- 예약할 상품이 없는 메이트는 목록에서 뺀다 (받은함 6차 K1).
-- 표와 기존 데이터는 바꾸지 않는다. 되돌리기: joined_at 한 줄과 상품 조건 두 줄을 뺀 이전 정의로 다시 만든다.
CREATE OR REPLACE FUNCTION public.public_list_providers(p_category text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0, p_event_type text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit int := least(greatest(coalesce(p_limit, 24), 1), 48);
  v_offset int := least(greatest(coalesce(p_offset, 0), 0), 2000);
begin
  if p_category is not null and p_category !~ '^[a-z0-9_-]{1,40}$' then return '[]'::jsonb; end if;
  if p_event_type is not null and p_event_type !~ '^[a-z_]{2,30}$' then return '[]'::jsonb; end if;
  if p_region is not null and char_length(p_region) > 20 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.ord1 desc, x.ord2 desc)
      from (
        select jsonb_build_object(
                 'slug', pp.slug, 'joined_at', pp.created_at, 'name', pp.display_name, 'headline', pp.headline,
                 'category_slug', pp.category_slug,
                 'category_name', (select c.name from public.provider_categories c where c.slug = pp.category_slug),
                 'regions', to_jsonb(pp.regions),
                 'cover', (select i.url from public.provider_portfolio_items i where i.provider_id = pp.user_id and i.kind = 'photo' order by i.sort_order, i.created_at limit 1),
                 'cover_path', (select f.storage_path from public.products p
                                   join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                   join public.product_version_photos f on f.version_id = v.id
                                  where p.provider_id = pp.user_id and p.status = 'active' order by v.reviewed_at desc, f.position limit 1),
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
           and exists (select 1 from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                        where p.provider_id = pp.user_id and p.status = 'active') -- 예약할 상품이 있는 메이트만 (K1). 소개 주소는 그대로 열린다
           and (p_category is null or exists (select 1 from public.provider_services l where l.user_id = pp.user_id and l.category_slug = any (private.service_family(p_category))))
           and (p_event_type is null
                or (exists (select 1 from public.provider_services l where l.user_id = pp.user_id and private.service_fits_event(p_event_type, l.category_slug))
                    and (not exists (select 1 from public.provider_event_types l where l.user_id = pp.user_id)
                         or exists (select 1 from public.provider_event_types l where l.user_id = pp.user_id and l.event_slug = any (private.event_family(p_event_type))))))
           and (p_region is null or p_region = any (pp.regions))
         order by 2 desc, 3 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$function$;
