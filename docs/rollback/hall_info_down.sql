-- 웨딩홀 핵심 정보(20270108000100) 되돌리기. 자동으로 실행되지 않는다.
-- 쓸 때: 대표 승인을 받고 이 내용을 새 마이그레이션 파일로 만들어 운영 DB 작업(production-db)으로 반영한다.
-- 순서: 이전 버전 사이트를 먼저 올린 뒤 실행한다. 메이트가 적은 정보는 private 표에 복사해 둔다.
create table private.backup_product_version_hall_info as table public.product_version_hall_info;
alter table private.backup_product_version_hall_info enable row level security;
revoke all on private.backup_product_version_hall_info from public, anon, authenticated;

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

drop function public.provider_save_hall_info(uuid, jsonb);
drop function public.public_hall_locations(text[]);
drop table public.product_version_hall_info;
