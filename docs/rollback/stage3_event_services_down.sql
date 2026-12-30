-- 3단계(20270106000100) 되돌리기. 자동으로 실행되지 않는다.
-- 쓸 때: 대표 승인을 받고 이 내용을 새 마이그레이션 파일로 만들어 운영 DB 작업(production-db)으로 반영한다.
-- 순서: 이전 버전 사이트를 먼저 올린 뒤 실행한다 (새 화면은 행사별 직군을 읽는다).
-- 회원·메이트·상품·예약 데이터는 지우지 않는다. 행사별 직군 설정은 private 표에 복사해 두고 정리한다.
-- 합쳐서 숨긴 세부 직군을 다시 연다. 바꾼 이름과 이어 준 직군 연결은 해가 없어 그대로 둔다 (이름은 관리자 화면에서 바꿀 수 있다).

create table private.stage3_backup_event_services as table public.event_services;
alter table private.stage3_backup_event_services enable row level security;
revoke all on private.stage3_backup_event_services from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_category_tree()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'events', (select coalesce(jsonb_agg(jsonb_build_object('slug', e.slug, 'parent_slug', e.parent_slug, 'name', e.name, 'name_en', e.name_en,
                 'description', e.description, 'icon', e.icon, 'image_path', e.image_path, 'status', x.status) order by e.sort_order, e.slug), '[]'::jsonb)
                 from public.event_types e left join public.event_types g on g.slug = e.parent_slug
                 cross join lateral (select case when 'hidden' in (e.status, g.status) then 'hidden' when 'coming_soon' in (e.status, g.status) then 'coming_soon' else 'open' end as status) x
                where x.status <> 'hidden' or exists (select 1 from public.product_version_events u where u.event_slug = e.slug)),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'parent_slug', c.parent_slug, 'name', c.name, 'name_en', c.name_en,
                 'description', c.description, 'icon', c.icon, 'image_path', c.image_path, 'extra_docs', c.extra_docs, 'status', x.status) order by c.sort_order, c.slug), '[]'::jsonb)
                 from public.provider_categories c left join public.provider_categories g on g.slug = c.parent_slug
                 cross join lateral (select case when 'hidden' in (c.status, g.status) then 'hidden' when 'coming_soon' in (c.status, g.status) then 'coming_soon' else 'open' end as status) x
                where x.status <> 'hidden' or exists (select 1 from public.provider_services u where u.category_slug = c.slug)))
$function$;

CREATE OR REPLACE FUNCTION public.admin_category_tree()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return jsonb_build_object(
    'events', (select jsonb_agg(to_jsonb(e) || jsonb_build_object(
                  'mate_count', (select count(distinct user_id) from public.provider_event_types where event_slug = any (private.event_family(e.slug))),
                  'product_count', (select count(*) from public.products p where p.status = 'active' and exists (select 1 from public.product_version_events l
                                       where l.version_id = p.published_version_id and l.event_slug = any (private.event_family(e.slug))))) order by e.sort_order, e.slug) from public.event_types e),
    'services', (select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                  'mate_count', (select count(distinct user_id) from public.provider_services where category_slug = any (private.service_family(c.slug))),
                  'product_count', (select count(*) from public.products p where p.status = 'active' and exists (select 1 from public.product_version_services l
                                       where l.version_id = p.published_version_id and l.category_slug = any (private.service_family(c.slug))))) order by c.sort_order, c.slug) from public.provider_categories c));
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_search_products(p_query text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0, p_min_price integer DEFAULT NULL::integer, p_max_price integer DEFAULT NULL::integer, p_day date DEFAULT NULL::date, p_min_rating numeric DEFAULT NULL::numeric)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, event_type_slug text, event_type_name text, regions text[], starting_price integer, cover_path text, provider_slug text, provider_name text, published_at timestamp with time zone, price_type text, review_count integer, rating_avg numeric, booking_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.event_type_slug, et.name, v.regions,
         v.starting_price, ph.storage_path, pp.slug, pp.display_name, v.reviewed_at, v.price_type, rv.cnt::integer, rv.avg, bk.cnt::integer
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
    left join lateral (select count(*) as cnt, round(avg(r.rating), 1) as avg from public.product_reviews r
                        where r.product_id = p.id and not r.is_hidden) rv on true
    left join lateral (select count(*) as cnt from public.product_reservations b
                        where b.product_id = p.id and b.status = 'accepted') bk on true
   where p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and (p_category is null or exists (select 1 from public.product_version_services l where l.version_id = v.id and l.category_slug = any (private.service_family(p_category))))
     and (p_event_type is null or exists (select 1 from public.product_version_events l where l.version_id = v.id and l.event_slug = any (private.event_family(p_event_type))))
     and (p_region is null or p_region = any (v.regions) or '전국' = any (v.regions))
     and (p_min_price is null or v.starting_price >= p_min_price)
     and (p_max_price is null or v.starting_price <= p_max_price)
     and (p_min_rating is null or rv.avg >= p_min_rating)
     and (p_day is null or (p_day >= (now() at time zone 'Asia/Seoul')::date and private.product_day_open(p.id, p_day)))
     and (nullif(btrim(p_query), '') is null
          or v.title ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or v.summary ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or pp.display_name ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%')
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            case when p_sort = 'rating' then rv.avg end desc nulls last,
            case when p_sort = 'popular' then bk.cnt end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$function$;

drop function public.public_list_providers(text, text, integer, integer, text);
CREATE OR REPLACE FUNCTION public.public_list_providers(p_category text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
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
           and (p_category is null or exists (select 1 from public.provider_services l where l.user_id = pp.user_id and l.category_slug = any (private.service_family(p_category))))
           and (p_region is null or p_region = any (pp.regions))
         order by 2 desc, 3 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.public_list_providers(text, text, integer, integer) from public;
grant execute on function public.public_list_providers(text, text, integer, integer) to anon, authenticated, service_role;

drop function public.admin_set_event_services(text, text[]);
drop function private.service_fits_event(text, text);
drop function private.event_service_slugs(text);
drop table public.event_services;
update public.provider_categories set status = 'open'
 where slug in ('announcer', 'producer', 'interpreter', 'studio', 'video_editor', 'content_creator', 'magician', 'artist', 'decorator', 'space_designer', 'private_chef', 'travel_planner', 'creator', 'custom_made', 'printing',
                'lighting', 'led', 'filming_gear', 'installation', 'small_wedding', 'studio_rental', 'tuxedo', 'hanbok', 'event_costume', 'hair', 'onsite_beauty');
