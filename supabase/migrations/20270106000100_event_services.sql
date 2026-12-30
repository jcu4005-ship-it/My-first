-- 3단계: 행사를 먼저 고르고, 그 행사에 필요한 직군만 보여 준다.
-- 행사(event_types)와 직군(provider_categories)은 그대로 두고 "어느 행사에 어떤 직군이 필요한가"만 새 표에 적는다.
-- 기존 회원·메이트·상품·예약 데이터는 바꾸거나 지우지 않는다. 되돌리기: docs/rollback/stage3_event_services_down.sql

-- 1. 세부 직군을 알아보기 쉽게 합친다 (열린 것 55개 → 29개). 합쳐진 옛 직군은 지우지 않고 숨긴다
create temporary table merge_map (old text, new text);
insert into merge_map values
  ('announcer', 'emcee'), ('producer', 'event_planner'), ('interpreter', 'event_staff'), ('studio', 'photographer'),
  ('video_editor', 'videographer'), ('content_creator', 'videographer'), ('magician', 'performer'), ('artist', 'performer'),
  ('decorator', 'florist'), ('space_designer', 'florist'), ('private_chef', 'catering'), ('travel_planner', 'guide'), ('creator', 'instructor'),
  ('custom_made', 'custom_goods'), ('printing', 'custom_goods'), ('printing', 'return_gift'),
  ('lighting', 'sound'), ('led', 'stage'), ('filming_gear', 'stage'), ('installation', 'stage'),
  ('small_wedding', 'wedding_hall'), ('studio_rental', 'party_room'), ('tuxedo', 'wedding_dress'), ('hanbok', 'wedding_dress'), ('event_costume', 'wedding_dress'),
  ('hair', 'makeup'), ('onsite_beauty', 'makeup');
-- 이름은 1단계 이름 그대로일 때만 바꾼다 (관리자가 고친 이름은 둔다)
update public.provider_categories c set name = m.name
  from (values ('singer', '축가 가수', '축가·연주'), ('performance', '뮤지션', '가수·밴드'), ('performer', '퍼포머', '공연·마술'), ('event_staff', '진행 스태프·의전', '진행 스태프·통역'),
               ('florist', '플로리스트', '꽃·장식'), ('dessert', '디저트', '케이크·디저트'), ('guide', '가이드', '여행 가이드'), ('instructor', '강사', '클래스 강사'),
               ('return_gift', '답례품', '청첩장·답례품'), ('custom_goods', '굿즈', '굿즈·인쇄물'), ('sound', '음향', '음향·조명'), ('stage', '무대', '무대·시공'),
               ('party_room', '파티룸·루프탑', '파티룸·연회장'), ('wedding_dress', '웨딩드레스', '드레스·의상'), ('makeup', '메이크업', '헤어·메이크업')) m (slug, now_name, name)
 where c.slug = m.slug and c.name = m.now_name;
update public.provider_categories set status = 'hidden' where slug in (select old from merge_map);
-- 이미 고른 메이트·상품·심사 중인 지원서는 합쳐진 직군에도 이어 준다 (고른 것은 그대로 둔다). 뮤지션은 웨딩에서 '축가·연주'로 찾을 수 있게 함께 잇는다
insert into merge_map values ('performance', 'singer');
insert into public.provider_services (user_id, category_slug)
  select distinct s.user_id, m.new from public.provider_services s join merge_map m on m.old = s.category_slug on conflict do nothing;
alter table public.product_version_services disable trigger product_version_services_guard;
insert into public.product_version_services (version_id, category_slug)
  select distinct s.version_id, m.new from public.product_version_services s join merge_map m on m.old = s.category_slug on conflict do nothing;
alter table public.product_version_services enable trigger product_version_services_guard;
delete from merge_map where old = 'performance';
update public.provider_applications a
   set category_slug = coalesce((select min(m.new) from merge_map m where m.old = a.category_slug), a.category_slug),
       service_slugs = (select coalesce(array_agg(distinct coalesce(m.new, s)), '{}') from unnest(a.service_slugs) s left join merge_map m on m.old = s)
 where a.status in ('draft', 'submitted', 'revision_requested')
   and (a.category_slug in (select old from merge_map) or a.service_slugs && (select array_agg(old) from merge_map));
drop table merge_map;

-- 2. 행사별 필요한 직군
create table public.event_services (
  event_slug text not null references public.event_types (slug),
  service_slug text not null references public.provider_categories (slug),
  sort_order integer not null default 1000,
  created_at timestamptz not null default now(),
  primary key (event_slug, service_slug)
);
create index event_services_service_idx on public.event_services (service_slug);
comment on table public.event_services is '행사별 필요한 세부 직군 (관리자가 고친다. 읽기와 쓰기는 함수로만)';
alter table public.event_services enable row level security;
revoke all on public.event_services from public, anon, authenticated;

insert into public.event_services (event_slug, service_slug, sort_order)
select v.e, s.slug, s.ord * 10 from (values
  ('wedding', 'wedding_hall,planner,wedding_dress,makeup,photographer,videographer,emcee,singer,florist,return_gift,jewelry,dessert'),
  ('corporate', 'event_planner,emcee,event_staff,meeting_room,party_room,photographer,videographer,performance,sound,stage,catering,custom_goods'),
  ('celebration', 'party_room,event_planner,emcee,photographer,videographer,performance,performer,makeup,florist,catering,dessert,return_gift'),
  ('party', 'party_room,event_planner,dj,emcee,performance,performer,photographer,videographer,florist,catering,bartender,dessert'),
  ('brand', 'event_planner,party_room,emcee,event_staff,model,influencer,photographer,videographer,stage,sound,catering,custom_goods'),
  ('experience', 'guide,instructor,stay,photographer')
) v (e, list) cross join lateral unnest(string_to_array(v.list, ',')) with ordinality as s (slug, ord);

-- 3. 도움 함수
-- 행사에 연결된 직군. 세부 행사에 따로 적은 것이 없으면 상위 행사의 것을 따른다
create function private.event_service_slugs(p_event text) returns text[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(l.service_slug order by l.sort_order, g.sort_order, c.sort_order, c.slug), '{}')
    from public.event_services l
    join public.provider_categories c on c.slug = l.service_slug
    left join public.provider_categories g on g.slug = c.parent_slug
   where l.event_slug = case when exists (select 1 from public.event_services o where o.event_slug = p_event) then p_event
                             else (select e.parent_slug from public.event_types e where e.slug = p_event) end
$$;
-- 이 직군을 이 행사 목록에 보여 줄지. 아직 어느 행사에도 연결하지 않은 직군(옛 직군 포함)은 막지 않는다
create function private.service_fits_event(p_event text, p_service text) returns boolean
language sql stable security definer set search_path to '' as $$
  select p_service = any (private.event_service_slugs(p_event))
      or not exists (select 1 from public.event_services l where l.service_slug = p_service)
$$;
revoke all on function private.event_service_slugs(text), private.service_fits_event(text, text) from public, anon, authenticated;

-- 4. 분류표에 행사별 직군을 함께 내려준다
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
    'event_services', (select coalesce(jsonb_object_agg(e.slug, to_jsonb(private.event_service_slugs(e.slug))), '{}'::jsonb) from public.event_types e where e.status <> 'hidden'),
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
    'event_services', (select coalesce(jsonb_object_agg(e.slug, to_jsonb(private.event_service_slugs(e.slug))), '{}'::jsonb) from public.event_types e),
    'services', (select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                  'mate_count', (select count(distinct user_id) from public.provider_services where category_slug = any (private.service_family(c.slug))),
                  'product_count', (select count(*) from public.products p where p.status = 'active' and exists (select 1 from public.product_version_services l
                                       where l.version_id = p.published_version_id and l.category_slug = any (private.service_family(c.slug))))) order by c.sort_order, c.slug) from public.provider_categories c));
end;
$function$;

-- 5. 목록: 행사를 고르면 그 행사에 필요한 직군만. 행사를 적지 않은 상품·메이트는 직군으로만 거른다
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
     and (p_event_type is null
          or ((v.event_type_slug is null or exists (select 1 from public.product_version_events l where l.version_id = v.id and l.event_slug = any (private.event_family(p_event_type))))
              and exists (select 1 from public.product_version_services l where l.version_id = v.id and private.service_fits_event(p_event_type, l.category_slug))))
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

drop function public.public_list_providers(text, text, integer, integer);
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

revoke all on function public.public_list_providers(text, text, integer, integer, text) from public;
grant execute on function public.public_list_providers(text, text, integer, integer, text) to anon, authenticated, service_role;

-- 6. 관리자: 행사에 필요한 직군 고치기
create function public.admin_set_event_services(p_event text, p_services text[]) returns integer
language plpgsql security definer set search_path to '' as $$
declare
  v_new text[];
  v_before text[];
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  perform 1 from public.event_types where slug = p_event for update;
  if not found then raise exception '행사를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select coalesce(array_agg(distinct s order by s), '{}') into v_new from unnest(coalesce(p_services, '{}')) s where btrim(coalesce(s, '')) <> '';
  if exists (select 1 from unnest(v_new) s where not exists (select 1 from public.provider_categories c where c.slug = s and c.parent_slug is not null)) then
    raise exception '세부 직군만 고를 수 있어요' using errcode = '22023';
  end if;
  select coalesce(array_agg(service_slug order by service_slug), '{}') into v_before from public.event_services where event_slug = p_event;
  delete from public.event_services where event_slug = p_event and service_slug <> all (v_new);
  insert into public.event_services (event_slug, service_slug) select p_event, s from unnest(v_new) s on conflict do nothing;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (auth.uid(), 'admin', 'category.event_services', 'event_category', null,
          jsonb_build_object('slug', p_event, 'services', to_jsonb(v_before)), jsonb_build_object('slug', p_event, 'services', to_jsonb(v_new)));
  return cardinality(v_new);
end;
$$;
revoke all on function public.admin_set_event_services(text, text[]) from public, anon;
grant execute on function public.admin_set_event_services(text, text[]) to authenticated, service_role;
