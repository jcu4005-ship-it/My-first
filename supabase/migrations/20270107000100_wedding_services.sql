-- 웨딩 직군 구성 (D-056, 2026-12-31 대표 승인). 되돌리기: docs/rollback/wedding_services_down.sql
-- 기존 회원·메이트·상품·예약 데이터는 바꾸거나 지우지 않는다.

-- 1. 새 직군: 하객 버스·웨딩카
insert into public.provider_categories (slug, name, parent_slug, sort_order, status, extra_docs)
values ('wedding_car', '하객 버스·웨딩카', 'equipment', 70, 'open', '버스나 차량 운행에 필요한 등록·허가 서류를 추가로 확인할 수 있어요')
on conflict (slug) do nothing;

-- 2. 직군 이름은 모든 행사가 함께 쓴다. 이 행사에서만 다르게 보일 이름을 따로 적는다 (비어 있으면 원래 이름)
alter table public.event_services add column label text not null default '' check (char_length(label) <= 30);
comment on column public.event_services.label is '이 행사에서만 보여 줄 직군 이름. 비어 있으면 원래 이름';
insert into public.event_services (event_slug, service_slug) values ('wedding', 'wedding_car'), ('wedding', 'catering') on conflict do nothing;
update public.event_services e set sort_order = s.ord * 10
  from unnest(string_to_array('wedding_hall,planner,wedding_dress,makeup,photographer,videographer,emcee,singer,florist,wedding_car,return_gift,catering,jewelry,dessert', ',')) with ordinality as s (slug, ord)
 where e.event_slug = 'wedding' and e.service_slug = s.slug;
update public.event_services e set label = m.label
  from (values ('florist', '부케·꽃'), ('catering', '피로연·출장 뷔페')) m (slug, label)
 where e.event_slug = 'wedding' and e.service_slug = m.slug;

-- 3. 웨딩홀 상품의 항목별 조건: 포함 / 지정 업체만 / 외부 업체 가능 / 추가 비용
create table public.product_version_hall_terms (
  version_id uuid not null references public.product_versions (id) on delete restrict,
  item text not null check (item in ('meal', 'flower', 'photo', 'video', 'emcee', 'singer', 'pyebaek', 'sound')),
  policy text not null check (policy in ('included', 'partner_only', 'outside_ok', 'extra')),
  extra_price integer check (extra_price between 1 and 100000000),
  primary key (version_id, item),
  -- 포함이면 금액이 없고, 추가 비용이면 금액이 꼭 있다. 나머지는 있어도 되고 없어도 된다
  constraint product_version_hall_terms_price check (case policy when 'included' then extra_price is null when 'extra' then extra_price is not null else true end)
);
comment on table public.product_version_hall_terms is '웨딩홀 상품의 항목별 포함 여부와 외부 업체 조건 (읽기와 쓰기는 함수로만)';
alter table public.product_version_hall_terms enable row level security;
revoke all on public.product_version_hall_terms from public, anon, authenticated;
create trigger product_version_hall_terms_guard before insert or update or delete on public.product_version_hall_terms
  for each row execute function private.guard_product_version_links();

-- 내 웨딩홀 상품(작성 중·보완 요청)의 조건을 통째로 바꾼다
create function public.provider_save_hall_terms(p_version_id uuid, p_terms jsonb) returns void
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
  if jsonb_typeof(coalesce(p_terms, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_terms) > 8 then
    raise exception '웨딩홀 항목 형식이 올바르지 않습니다' using errcode = '22023';
  end if;
  if jsonb_array_length(p_terms) > 0 and not exists (select 1 from public.product_version_services s where s.version_id = v.id and s.category_slug = 'wedding_hall') then
    raise exception '웨딩홀 상품에만 항목별 조건을 적을 수 있어요' using errcode = '22023';
  end if;
  delete from public.product_version_hall_terms where version_id = v.id;
  begin
    insert into public.product_version_hall_terms (version_id, item, policy, extra_price)
    select v.id, t ->> 'item', t ->> 'policy', (t ->> 'extra_price')::integer from jsonb_array_elements(p_terms) t;
  exception when check_violation or not_null_violation or unique_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception '웨딩홀 항목의 조건이나 금액을 확인해 주세요' using errcode = '22023';
  end;
end;
$$;
revoke all on function public.provider_save_hall_terms(uuid, jsonb) from public, anon;
grant execute on function public.provider_save_hall_terms(uuid, jsonb) to authenticated, service_role;

-- 4. 읽기·수정본 만들기에 새 항목을 더한다 (나머지는 그대로)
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
    'event_labels', (select coalesce(jsonb_object_agg(e.slug, l.labels), '{}'::jsonb) from public.event_types e
                       cross join lateral (select jsonb_object_agg(s.service_slug, s.label) as labels from public.event_services s
                                            where s.label <> '' and s.event_slug = case when exists (select 1 from public.event_services o where o.event_slug = e.slug) then e.slug else e.parent_slug end) l
                      where e.status <> 'hidden' and l.labels is not null),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'parent_slug', c.parent_slug, 'name', c.name, 'name_en', c.name_en,
                 'description', c.description, 'icon', c.icon, 'image_path', c.image_path, 'extra_docs', c.extra_docs, 'status', x.status) order by c.sort_order, c.slug), '[]'::jsonb)
                 from public.provider_categories c left join public.provider_categories g on g.slug = c.parent_slug
                 cross join lateral (select case when 'hidden' in (c.status, g.status) then 'hidden' when 'coming_soon' in (c.status, g.status) then 'coming_soon' else 'open' end as status) x
                where x.status <> 'hidden' or exists (select 1 from public.provider_services u where u.category_slug = c.slug)))
$function$;
