-- 상품 정보 보강(소요 시간·상담 상품), 분야 추가와 관리자 분야 관리, 상품 검색 필터(가격대·날짜·평점·인기순)
-- 기존 표에 열만 추가하고, 기존 함수는 새 열을 다루도록 고친다. 데이터 삭제 없음.

alter table public.product_versions
  add column service_duration text not null default '' check (char_length(service_duration) <= 40),
  add column price_type text not null default 'fixed' check (price_type in ('fixed', 'consult')); -- consult = 유료 상담 예약 상품(상담 가격·범위를 적는다)

insert into public.provider_categories (slug, name, description, sort_order) values
  ('studio', '웨딩 스튜디오', '촬영 콘셉트와 공간으로 고르는 스튜디오', 50),
  ('decoration', '플라워·공간 스타일링', '실제 시공 사진으로 고르는 공간 연출', 60),
  ('performance', '공연·연주', '연주 영상과 편성으로 고르는 공연팀', 70),
  ('mc', '행사 MC', '기업 행사와 파티를 이끄는 진행자', 80),
  ('event_planner', '행사 기획·연출', '기획부터 현장 운영까지 맡는 전문가', 90),
  ('sound_light', '음향·조명', '장비와 현장 경험으로 고르는 전문가', 100),
  ('party', '파티·가족 행사', '돌잔치와 파티를 준비하는 전문가', 110),
  ('etc', '기타 행사 서비스', '그 밖에 행사에 필요한 서비스', 900)
on conflict (slug) do nothing;

CREATE OR REPLACE FUNCTION private.product_version_json(p_version uuid, p_internal boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
      'slug', p.slug, 'version_no', v.version_no, 'title', v.title, 'summary', v.summary,
      'description', v.description, 'category_slug', p.category_slug, 'event_type_slug', v.event_type_slug,
      'regions', to_jsonb(v.regions), 'starting_price', v.starting_price, 'price_note', v.price_note,
      'service_duration', v.service_duration, 'price_type', v.price_type,
      'inclusions', to_jsonb(v.inclusions), 'cancellation_policy', v.cancellation_policy,
      'options', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'extra_price', o.extra_price,
                                                               'description', o.description) order by o.position)
                             from public.product_version_options o where o.version_id = v.id), '[]'::jsonb),
      'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.storage_path, 'alt', f.alt) order by f.position)
                            from public.product_version_photos f where f.version_id = v.id), '[]'::jsonb)
    ) || case when p_internal then
      jsonb_build_object('version_id', v.id, 'product_id', p.id, 'status', v.status, 'product_status', p.status,
                         'published_version_id', p.published_version_id, 'submitted_at', v.submitted_at,
                         'reviewed_at', v.reviewed_at, 'review_note', v.review_note)
    else '{}'::jsonb end
    from public.product_versions v join public.products p on p.id = v.product_id
   where v.id = p_version
$function$;

CREATE OR REPLACE FUNCTION private.guard_product_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.status is distinct from old.status then
    if not ((old.status, new.status) in (
      ('draft', 'submitted'), ('draft', 'rejected'),
      ('revision_requested', 'submitted'), ('revision_requested', 'rejected'),
      ('submitted', 'approved'), ('submitted', 'revision_requested'), ('submitted', 'rejected'), ('submitted', 'draft'),
      ('approved', 'superseded')
    )) then
      raise exception '허용되지 않는 상품 상태 변경입니다 (% → %)', old.status, new.status using errcode = '22023';
    end if;
  end if;
  if old.status in ('submitted', 'approved', 'rejected', 'superseded') and
     (old.product_id, old.version_no, old.title, old.summary, old.description, old.event_type_slug, old.regions,
      old.starting_price, old.price_note, old.inclusions, old.cancellation_policy, old.service_duration, old.price_type)
     is distinct from
     (new.product_id, new.version_no, new.title, new.summary, new.description, new.event_type_slug, new.regions,
      new.starting_price, new.price_note, new.inclusions, new.cancellation_policy, new.service_duration, new.price_type) then
    raise exception '심사 중이거나 확정된 상품 버전은 내용을 바꿀 수 없습니다' using errcode = '22023';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_start_product_revision(p_product_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  p public.products;
  src public.product_versions;
  v_new uuid;
begin
  select * into p from public.products where id = p_product_id and provider_id = v_user for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if p.status <> 'active' then
    raise exception '보관했거나 판매가 중지된 상품은 수정본을 만들 수 없어요' using errcode = '22023';
  end if;
  if exists (select 1 from public.product_versions
              where product_id = p.id and status in ('draft', 'submitted', 'revision_requested')) then
    raise exception '이미 진행 중인 수정본이 있어요. 그 수정본을 먼저 마무리해 주세요' using errcode = '22023';
  end if;
  select * into src from public.product_versions
   where product_id = p.id order by (id = p.published_version_id) desc, version_no desc limit 1;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions,
                                       starting_price, price_note, inclusions, cancellation_policy, service_duration, price_type)
  values (p.id, (select max(version_no) + 1 from public.product_versions where product_id = p.id),
          src.title, src.summary, src.description, src.event_type_slug, src.regions,
          src.starting_price, src.price_note, src.inclusions, src.cancellation_policy, src.service_duration, src.price_type)
  returning id into v_new;
  insert into public.product_version_options (version_id, position, name, extra_price, description)
    select v_new, position, name, extra_price, description from public.product_version_options where version_id = src.id;
  insert into public.product_version_photos (version_id, position, storage_path, alt)
    select v_new, position, storage_path, alt from public.product_version_photos where version_id = src.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product_version.start_revision', 'product_version', v_new,
          jsonb_build_object('product_id', p.id, 'copied_from', src.id));
  return v_new;
end;
$function$;

drop function public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.provider_save_product_version(p_version_id uuid, p_title text, p_summary text, p_description text, p_event_type text, p_regions text[], p_starting_price integer, p_price_note text, p_inclusions text[], p_cancellation_policy text, p_options jsonb, p_photos jsonb, p_service_duration text default '', p_price_type text default 'fixed')
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v public.product_versions;
  v_regions text[];
  v_inclusions text[];
  v_item jsonb;
  v_name text;
  v_price integer;
  v_path text;
begin
  select pv.* into v from public.product_versions pv join public.products p on p.id = pv.product_id
   where pv.id = p_version_id and p.provider_id = v_user for update of pv;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.status not in ('draft', 'revision_requested') then
    raise exception '심사 중이거나 확정된 버전은 수정할 수 없어요. 새 수정본을 만들어 주세요' using errcode = '22023';
  end if;
  if p_event_type is not null and not exists (select 1 from public.event_types where slug = p_event_type and is_active) then
    raise exception '없는 행사 유형입니다' using errcode = '22023';
  end if;
  if p_price_type is null or p_price_type not in ('fixed', 'consult') then
    raise exception '상품 유형이 올바르지 않습니다' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_service_duration, ''))) > 40 then
    raise exception '소요 시간은 40자까지 적을 수 있어요' using errcode = '22023';
  end if;
  if p_starting_price is not null and p_starting_price not between 0 and 100000000 then
    raise exception '시작가는 0원 이상 1억 원 이하로 입력하세요' using errcode = '22023';
  end if;

  select coalesce(array_agg(x order by o), '{}') into v_regions
    from (select btrim(r) as x, min(ord) as o from unnest(coalesce(p_regions, '{}')) with ordinality as t(r, ord)
           where btrim(r) <> '' group by btrim(r)) s;
  if cardinality(v_regions) > 10 or exists (select 1 from unnest(v_regions) r where char_length(r) > 20) then
    raise exception '활동 지역은 최대 10곳, 한 곳당 20자까지예요' using errcode = '22023';
  end if;
  select coalesce(array_agg(btrim(r) order by ord), '{}') into v_inclusions
    from unnest(coalesce(p_inclusions, '{}')) with ordinality as t(r, ord) where btrim(r) <> '';
  if cardinality(v_inclusions) > 20 or exists (select 1 from unnest(v_inclusions) r where char_length(r) > 100) then
    raise exception '포함 내용은 최대 20줄, 한 줄당 100자까지예요' using errcode = '22023';
  end if;

  if p_options is not null and jsonb_typeof(p_options) <> 'array' then
    raise exception '옵션 형식이 올바르지 않습니다' using errcode = '22023';
  end if;
  if p_photos is not null and jsonb_typeof(p_photos) <> 'array' then
    raise exception '사진 형식이 올바르지 않습니다' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_options, '[]'::jsonb)) > 10 then
    raise exception '옵션은 최대 10개까지예요' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) > 8 then
    raise exception '사진은 최대 8장까지예요' using errcode = '22023';
  end if;

  update public.product_versions set
    title = btrim(coalesce(p_title, '')), summary = btrim(coalesce(p_summary, '')),
    description = btrim(coalesce(p_description, '')), event_type_slug = p_event_type,
    regions = v_regions, starting_price = p_starting_price, price_note = btrim(coalesce(p_price_note, '')),
    inclusions = v_inclusions, cancellation_policy = btrim(coalesce(p_cancellation_policy, '')),
    service_duration = btrim(coalesce(p_service_duration, '')), price_type = p_price_type
  where id = v.id;

  delete from public.product_version_options where version_id = v.id;
  for i in 0 .. jsonb_array_length(coalesce(p_options, '[]'::jsonb)) - 1 loop
    v_item := p_options -> i;
    v_name := btrim(coalesce(v_item ->> 'name', ''));
    if v_name = '' or char_length(v_name) > 40 then
      raise exception '옵션 이름은 1~40자로 입력하세요' using errcode = '22023';
    end if;
    begin
      v_price := coalesce(nullif(v_item ->> 'extra_price', ''), '0')::integer;
    exception when others then
      raise exception '옵션 추가 금액이 올바르지 않습니다' using errcode = '22023';
    end;
    if v_price not between 0 and 100000000 then
      raise exception '옵션 추가 금액은 0원 이상 1억 원 이하로 입력하세요' using errcode = '22023';
    end if;
    insert into public.product_version_options (version_id, position, name, extra_price, description)
    values (v.id, i, v_name, v_price, left(btrim(coalesce(v_item ->> 'description', '')), 200));
  end loop;

  delete from public.product_version_photos where version_id = v.id;
  for i in 0 .. jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) - 1 loop
    v_item := p_photos -> i;
    v_path := btrim(coalesce(v_item ->> 'path', ''));
    if split_part(v_path, '/', 1) <> v_user::text or char_length(v_path) <= char_length(v_user::text) + 1 then
      raise exception '본인이 올린 사진만 사용할 수 있습니다' using errcode = '22023';
    end if;
    insert into public.product_version_photos (version_id, position, storage_path, alt)
    values (v.id, i, v_path, left(btrim(coalesce(v_item ->> 'alt', '')), 100));
  end loop;

  update public.products set updated_at = now() where id = v.product_id;
end;
$function$;
revoke all on function public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text) to authenticated;

drop function public.public_search_products(text, text, text, text, text, integer, integer);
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
     and (p_category is null or p.category_slug = p_category)
     and (p_event_type is null or v.event_type_slug = p_event_type)
     and (p_region is null or p_region = any (v.regions) or '전국' = any (v.regions))
     and (p_min_price is null or v.starting_price >= p_min_price)
     and (p_max_price is null or v.starting_price <= p_max_price)
     and (p_min_rating is null or rv.avg >= p_min_rating)
     and (p_day is null or exists (select 1 from public.product_availability a where a.product_id = p.id and a.day = p_day
                                      and a.state = 'open' and a.day >= (now() at time zone 'Asia/Seoul')::date))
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
revoke all on function public.public_search_products(text, text, text, text, text, integer, integer, integer, integer, date, numeric) from public;
grant execute on function public.public_search_products(text, text, text, text, text, integer, integer, integer, integer, date, numeric) to anon, authenticated;

-- 관리자: 분야 목록·추가·수정 (사용 중인 분야는 지우지 않고 끄기만 한다)
create function public.admin_list_categories()
returns table (slug text, name text, description text, sort_order integer, is_active boolean, provider_count bigint, product_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    select c.slug, c.name, c.description, c.sort_order, c.is_active,
           (select count(*) from public.provider_profiles pp where pp.category_slug = c.slug),
           (select count(*) from public.products p where p.category_slug = c.slug)
      from public.provider_categories c order by c.sort_order, c.slug;
end;
$$;

create function public.admin_save_category(p_slug text, p_name text, p_description text, p_sort_order integer, p_is_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_before jsonb;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if p_slug is null or p_slug !~ '^[a-z_]{2,30}$' then raise exception '주소 이름은 영문 소문자와 밑줄 2~30자로 적어 주세요' using errcode = '22023'; end if;
  if char_length(v_name) not between 2 and 20 then raise exception '분야 이름은 2~20자로 적어 주세요' using errcode = '22023'; end if;
  if char_length(v_desc) > 80 then raise exception '설명은 80자까지 적을 수 있어요' using errcode = '22023'; end if;
  if p_sort_order is null or p_sort_order not between 0 and 9999 then raise exception '순서는 0~9999 숫자로 적어 주세요' using errcode = '22023'; end if;
  select to_jsonb(c) into v_before from public.provider_categories c where c.slug = p_slug for update;
  insert into public.provider_categories (slug, name, description, sort_order, is_active)
  values (p_slug, v_name, v_desc, p_sort_order, coalesce(p_is_active, true))
  on conflict (slug) do update set name = excluded.name, description = excluded.description, sort_order = excluded.sort_order, is_active = excluded.is_active;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (auth.uid(), 'admin', 'category.save', 'provider_category', null, v_before,
          jsonb_build_object('slug', p_slug, 'name', v_name, 'sort_order', p_sort_order, 'is_active', coalesce(p_is_active, true)));
end;
$$;
revoke all on function public.admin_list_categories() from public, anon;
grant execute on function public.admin_list_categories() to authenticated;
revoke all on function public.admin_save_category(text, text, text, integer, boolean) from public, anon;
grant execute on function public.admin_save_category(text, text, text, integer, boolean) to authenticated;

-- 전문가 공개 프로필: 승인된 상품에 올린 실제 사진을 포트폴리오로 함께 보여 준다 (심사를 통과한 사진만)
create or replace function public.public_get_provider(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  pp public.provider_profiles;
begin
  if p_slug is null or p_slug !~ '^[A-Za-z0-9_-]{1,40}$' then return null; end if;
  select * into pp from public.provider_profiles where slug = p_slug;
  if not found or not private.provider_is_listable(pp.user_id) then return null; end if;
  return jsonb_build_object(
    'slug', pp.slug, 'name', pp.display_name, 'headline', pp.headline, 'bio', pp.bio, 'career', pp.career,
    'regions', to_jsonb(pp.regions), 'style_tags', to_jsonb(pp.style_tags), 'verification_level', pp.verification_level,
    'category_name', (select name from public.provider_categories where slug = pp.category_slug),
    'member_since', pp.created_at,
    'trust', jsonb_build_object(
      'completed', (select count(*) from public.product_reservations
                     where provider_id = pp.user_id and status = 'accepted' and event_day < (now() at time zone 'Asia/Seoul')::date),
      'review_count', (select count(*) from public.product_reviews where provider_id = pp.user_id and not is_hidden),
      'avg', (select round(avg(rating)::numeric, 1) from public.product_reviews where provider_id = pp.user_id and not is_hidden)),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('kind', i.kind, 'url', i.url, 'title', i.title, 'caption', i.caption) order by i.sort_order, i.created_at)
                             from public.provider_portfolio_items i where i.provider_id = pp.user_id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', x.path, 'alt', x.alt)) from (
                          select f.storage_path as path, f.alt
                            from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                            join public.product_version_photos f on f.version_id = v.id
                           where p.provider_id = pp.user_id and p.status = 'active' order by v.reviewed_at desc, f.position limit 12) x), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title, 'summary', x.summary, 'starting_price', x.starting_price,
                                                              'price_type', x.price_type, 'cover_path', x.cover_path) order by x.reviewed_at desc)
                            from (select p.slug, v.title, v.summary, v.starting_price, v.price_type, v.reviewed_at,
                                         (select f.storage_path from public.product_version_photos f where f.version_id = v.id order by f.position limit 1) as cover_path
                                    from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                   where p.provider_id = pp.user_id and p.status = 'active' limit 50) x), '[]'::jsonb));
end;
$$;

-- 전문가 목록: 심사를 통과한 상품 사진을 대표 사진으로 함께 준다
create or replace function public.public_list_providers(p_category text default null, p_region text default null, p_limit int default 24, p_offset int default 0)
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
           and (p_category is null or pp.category_slug = p_category)
           and (p_region is null or p_region = any (pp.regions))
         order by 2 desc, 3 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$$;
