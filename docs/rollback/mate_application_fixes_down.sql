-- 20270117000100_mate_application_fixes.sql 되돌리기.
-- 영상을 2개 넘게 올린 지원서가 있으면 개수 조건(11개)은 되살리지 않고 13개로 둔다. 자료는 지우지 않는다.
begin;
drop function public.save_mate_application(text, text, text, text[], text[], text, text, boolean, text, text, text);
create function public.save_mate_application(
  p_category text, p_display_name text, p_bio text, p_regions text[], p_works text[],
  p_number text, p_document_path text, p_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_works text[] := coalesce(p_works, '{}');
  a public.provider_applications;
  b public.provider_application_business;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(v_works) u where u is null or char_length(u) > 500 or u !~
       ('^https://[^/]+/storage/v1/object/public/(product-photos/' || v_user || '/work-[0-9a-z-]+\.(jpg|png|webp)|mate-videos/' || v_user || '/work-[0-9a-z-]+\.(mp4|mov))$')) then
    raise exception '직접 올린 사진과 영상만 넣을 수 있습니다' using errcode = '22023';
  end if;
  if (select count(*) from unnest(v_works) u where u ~ '\.(mp4|mov)$') > 1 or (select count(*) from unnest(v_works) u where u !~ '\.(mp4|mov)$') > 10 then
    raise exception '사진은 10장, 영상은 1개까지 올릴 수 있습니다' using errcode = '22023';
  end if;
  select * into a from public.provider_applications
   where applicant_id = v_user and status in ('draft', 'submitted', 'reviewing', 'revision_requested') for update;
  v_id := public.save_provider_application(
    p_category, p_display_name, a.headline, p_bio, a.career, p_regions, a.style_tags, a.portfolio_url, a.video_url, a.instagram_handle,
    a.service_intro, p_consent, array_remove(a.service_slugs, a.category_slug), coalesce(nullif(a.event_slugs, '{}'), array['wedding']));
  update public.provider_applications set work_urls = v_works where id = v_id;
  select * into b from public.provider_application_business where application_id = v_id;
  perform private.write_application_business(v_id, v_user, b.business_type, p_number, b.legal_name, b.representative_name,
                                             b.business_address, b.business_region, b.business_item, p_document_path);
  return v_id;
end;
$$;
revoke all on function public.save_mate_application(text, text, text, text[], text[], text, text, boolean) from public, anon;
grant execute on function public.save_mate_application(text, text, text, text[], text[], text, text, boolean) to authenticated;
drop function private.business_type_of(text);
create or replace function private.is_valid_business_number(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  w int[] := array[1, 3, 7, 1, 3, 7, 1, 3, 5];
  s int := 0;
begin
  if p is null or p !~ '^[0-9]{10}$' then
    return false;
  end if;
  for i in 1..9 loop
    s := s + substr(p, i, 1)::int * w[i];
  end loop;
  s := s + (substr(p, 9, 1)::int * 5) / 10;
  return (10 - s % 10) % 10 = substr(p, 10, 1)::int;
end;
$$;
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
commit;
