-- 웨딩홀 핵심 정보 (D-057, 2026-12-31 대표 승인). 되돌리기: docs/rollback/hall_info_down.sql
-- 안내로만 보여 준다. 예약 금액 계산(기본 가격 + 옵션)은 바꾸지 않는다. 기존 데이터는 바꾸거나 지우지 않는다.

-- 1. 웨딩홀 상품마다 한 줄. 비워 둔 칸은 null(글자는 '')이고, 고객에게는 "예식장에 확인하세요"로 보인다
create table public.product_version_hall_info (
  version_id uuid primary key references public.product_versions (id) on delete restrict,
  region text not null default '' check (region in ('', '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주')),
  district text not null default '' check (district = '' or (region <> '' and char_length(district) <= 20 and district ~ '^[가-힣]+(시|군|구)( [가-힣]+구)?$')),
  seats integer check (seats between 1 and 10000),
  max_guests integer check (max_guests between 1 and 10000),
  min_guarantee integer check (min_guarantee between 1 and 10000),
  meal_type text not null default '' check (meal_type in ('', 'buffet', 'course', 'table', 'other')),
  meal_price integer check (meal_price between 1 and 1000000),
  rental_price integer check (rental_price between 0 and 100000000),
  interval_min integer check (interval_min between 10 and 720),
  constraint product_version_hall_info_guests check (seats <= max_guests and min_guarantee <= max_guests)
);
comment on table public.product_version_hall_info is '웨딩홀 상품의 위치·인원·식대·대관료·예식 간격 안내 (예약 금액 계산에 쓰지 않는다. 읽기와 쓰기는 함수로만)';
alter table public.product_version_hall_info enable row level security;
revoke all on public.product_version_hall_info from public, anon, authenticated;
create trigger product_version_hall_info_guard before insert or update or delete on public.product_version_hall_info
  for each row execute function private.guard_product_version_links();

-- 2. 내 웨딩홀 상품(작성 중·보완 요청)의 정보를 저장한다. null 이면 지운다
create function public.provider_save_hall_info(p_version_id uuid, p_info jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare
  v public.product_versions;
begin
  select pv.* into v from public.product_versions pv join public.products p on p.id = pv.product_id
   where pv.id = p_version_id and p.provider_id = auth.uid() for update of pv;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.status not in ('draft', 'revision_requested') then
    raise exception '심사 중이거나 확정된 버전은 수정할 수 없어요. 새 수정본을 만들어 주세요' using errcode = '22023';
  end if;
  if p_info is null or jsonb_typeof(p_info) = 'null' then
    delete from public.product_version_hall_info where version_id = v.id;
    return;
  end if;
  if jsonb_typeof(p_info) <> 'object' then raise exception '웨딩홀 정보 형식이 올바르지 않습니다' using errcode = '22023'; end if;
  if not exists (select 1 from public.product_version_services s where s.version_id = v.id and s.category_slug = 'wedding_hall') then
    raise exception '웨딩홀 상품에만 웨딩홀 정보를 적을 수 있어요' using errcode = '22023';
  end if;
  begin
    delete from public.product_version_hall_info where version_id = v.id;
    insert into public.product_version_hall_info (version_id, region, district, seats, max_guests, min_guarantee, meal_type, meal_price, rental_price, interval_min)
    values (v.id, btrim(coalesce(p_info ->> 'region', '')), btrim(coalesce(p_info ->> 'district', '')), (p_info ->> 'seats')::integer, (p_info ->> 'max_guests')::integer,
            (p_info ->> 'min_guarantee')::integer, coalesce(p_info ->> 'meal_type', ''), (p_info ->> 'meal_price')::integer, (p_info ->> 'rental_price')::integer, (p_info ->> 'interval_min')::integer);
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception '웨딩홀 정보에 적은 지역, 인원, 금액을 확인해 주세요' using errcode = '22023';
  end;
end;
$$;
revoke all on function public.provider_save_hall_info(uuid, jsonb) from public, anon;
grant execute on function public.provider_save_hall_info(uuid, jsonb) to authenticated, service_role;

-- 3. 목록 카드에 적을 웨딩홀 위치 (공개 중인 상품만)
create function public.public_hall_locations(p_slugs text[]) returns table (slug text, region text, district text)
language sql stable security definer set search_path to '' as $$
  select p.slug, i.region, i.district
    from public.products p
    join public.product_version_hall_info i on i.version_id = p.published_version_id
   where p.slug = any (p_slugs[1:50]) and i.region <> '' and private.product_is_public(p.id)
     and exists (select 1 from public.product_version_services s where s.version_id = i.version_id and s.category_slug = 'wedding_hall')
$$;
revoke all on function public.public_hall_locations(text[]) from public;
grant execute on function public.public_hall_locations(text[]) to anon, authenticated, service_role;

-- 4. 읽기·수정본 만들기에 새 정보를 더한다 (나머지는 그대로)
CREATE OR REPLACE FUNCTION private.product_version_json(p_version uuid, p_internal boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
      'slug', p.slug, 'version_no', v.version_no, 'title', v.title, 'summary', v.summary,
      'description', v.description, 'category_slug', p.category_slug, 'event_type_slug', v.event_type_slug,
      'services', coalesce((select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by (c.slug = p.category_slug) desc, c.sort_order)
                              from public.product_version_services l join public.provider_categories c on c.slug = l.category_slug where l.version_id = v.id), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name) order by e.sort_order)
                            from public.product_version_events l join public.event_types e on e.slug = l.event_slug where l.version_id = v.id), '[]'::jsonb),
      'regions', to_jsonb(v.regions), 'starting_price', v.starting_price, 'price_note', v.price_note,
      'service_duration', v.service_duration, 'price_type', v.price_type,
      'inclusions', to_jsonb(v.inclusions), 'cancellation_policy', v.cancellation_policy,
      'options', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'extra_price', o.extra_price,
                                                               'description', o.description) order by o.position)
                             from public.product_version_options o where o.version_id = v.id), '[]'::jsonb),
      'hall_info', (select to_jsonb(i) - 'version_id' from public.product_version_hall_info i where i.version_id = v.id),
      'hall_terms', coalesce((select jsonb_agg(jsonb_build_object('item', h.item, 'policy', h.policy, 'extra_price', h.extra_price) order by h.item)
                                from public.product_version_hall_terms h where h.version_id = v.id), '[]'::jsonb),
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
  insert into public.product_version_services (version_id, category_slug)
    select v_new, category_slug from public.product_version_services where version_id = src.id on conflict do nothing;
  insert into public.product_version_events (version_id, event_slug)
    select v_new, event_slug from public.product_version_events where version_id = src.id on conflict do nothing;
  insert into public.product_version_options (version_id, position, name, extra_price, description)
    select v_new, position, name, extra_price, description from public.product_version_options where version_id = src.id;
  insert into public.product_version_hall_info (version_id, region, district, seats, max_guests, min_guarantee, meal_type, meal_price, rental_price, interval_min)
    select v_new, region, district, seats, max_guests, min_guarantee, meal_type, meal_price, rental_price, interval_min from public.product_version_hall_info where version_id = src.id;
  insert into public.product_version_hall_terms (version_id, item, policy, extra_price)
    select v_new, item, policy, extra_price from public.product_version_hall_terms where version_id = src.id;
  insert into public.product_version_photos (version_id, position, storage_path, alt)
    select v_new, position, storage_path, alt from public.product_version_photos where version_id = src.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product_version.start_revision', 'product_version', v_new,
          jsonb_build_object('product_id', p.id, 'copied_from', src.id));
  return v_new;
end;
$function$;
