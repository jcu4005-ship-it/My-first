-- 입점 지원 고치기 (D-083, 대표 답 2027-01-02, 받은함 8차)
--  ① 상호, 대표자명, 주소는 메이트가 적고 운영팀은 사업자등록증과 견주어 확인만 한다. 유형과 시·도는 번호와 주소로 안다.
--  ② 영상은 3개까지. ③ 모두 0인 사업자등록번호는 거절한다.
--  ④ 승인된 메이트는 상품이 없어도 목록에 나온다 (화면에 "상품 준비 중"). 예약은 지금처럼 상품이 있어야 된다.
-- 기존 자료는 바꾸거나 지우지 않는다. 새 칸은 비워서 불러도 되므로 예전 사이트의 저장도 그대로 된다.
-- 되돌리기: docs/rollback/mate_application_fixes_down.sql

alter table public.provider_applications drop constraint provider_applications_work_urls_check;
alter table public.provider_applications add constraint provider_applications_work_urls_check check (cardinality(work_urls) <= 13);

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
  if p is null or p !~ '^[0-9]{10}$' or p = '0000000000' then
    return false;
  end if;
  for i in 1..9 loop
    s := s + substr(p, i, 1)::int * w[i];
  end loop;
  s := s + (substr(p, 9, 1)::int * 5) / 10;
  return (10 - s % 10) % 10 = substr(p, 10, 1)::int;
end;
$$;

-- 사업자등록번호 가운데 두 자리: 81~88은 법인과 단체, 나머지는 개인. 틀리면 운영팀이 심사하면서 고친다
create function private.business_type_of(p_number text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_number !~ '^[0-9]{10}$' or p_number is null then null when substr(p_number, 4, 2) between '81' and '88' then 'corporate' else 'individual' end
$$;
revoke all on function private.business_type_of(text) from public, anon, authenticated;

drop function public.save_mate_application(text, text, text, text[], text[], text, text, boolean);
create function public.save_mate_application(
  p_category text, p_display_name text, p_bio text, p_regions text[], p_works text[],
  p_number text, p_document_path text, p_consent boolean,
  p_legal_name text default null, p_representative text default null, p_address text default null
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
  v_num text := regexp_replace(coalesce(p_number, ''), '[^0-9]', '', 'g');
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(v_works) u where u is null or char_length(u) > 500 or u !~
       ('^https://[^/]+/storage/v1/object/public/(product-photos/' || v_user || '/work-[0-9a-z-]+\.(jpg|png|webp)|mate-videos/' || v_user || '/work-[0-9a-z-]+\.(mp4|mov))$')) then
    raise exception '직접 올린 사진과 영상만 넣을 수 있습니다' using errcode = '22023';
  end if;
  if (select count(*) from unnest(v_works) u where u ~ '\.(mp4|mov)$') > 3 or (select count(*) from unnest(v_works) u where u !~ '\.(mp4|mov)$') > 10 then
    raise exception '사진은 10장, 영상은 3개까지 올릴 수 있습니다' using errcode = '22023';
  end if;
  select * into a from public.provider_applications
   where applicant_id = v_user and status in ('draft', 'submitted', 'reviewing', 'revision_requested') for update;
  v_id := public.save_provider_application(
    p_category, p_display_name, a.headline, p_bio, a.career, p_regions, a.style_tags, a.portfolio_url, a.video_url, a.instagram_handle,
    a.service_intro, p_consent, array_remove(a.service_slugs, a.category_slug), coalesce(nullif(a.event_slugs, '{}'), array['wedding']));
  update public.provider_applications set work_urls = v_works where id = v_id;
  select * into b from public.provider_application_business where application_id = v_id;
  -- 사업자 유형은 번호 가운데 두 자리로 고른다. 같은 번호면 운영팀이 고친 유형을 그대로 둔다
  perform private.write_application_business(v_id, v_user,
    case when b.business_type is not null and b.business_number is not distinct from nullif(v_num, '') then b.business_type else private.business_type_of(v_num) end,
    p_number, coalesce(p_legal_name, b.legal_name), coalesce(p_representative, b.representative_name),
    coalesce(p_address, b.business_address), case when p_address is null then b.business_region else private.region_of_address(p_address) end,
    b.business_item, p_document_path);
  return v_id;
end;
$$;
revoke all on function public.save_mate_application(text, text, text, text[], text[], text, text, boolean, text, text, text) from public, anon;
grant execute on function public.save_mate_application(text, text, text, text[], text[], text, text, boolean, text, text, text) to authenticated;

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
    select jsonb_agg(x.j order by x.ord0 desc, x.ord1 desc, x.ord2 desc)
      from (
        select jsonb_build_object(
                 'slug', pp.slug, 'joined_at', pp.created_at, 'has_product', exists (select 1 from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                        where p.provider_id = pp.user_id and p.status = 'active'), 'name', pp.display_name, 'headline', pp.headline,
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
               exists (select 1 from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                        where p.provider_id = pp.user_id and p.status = 'active') as ord0, -- 예약할 상품이 있는 메이트가 먼저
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
         order by 2 desc, 3 desc, 4 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$function$;
