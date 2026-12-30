-- 1단계(20270105000100) 되돌리기. 자동으로 실행되지 않는다.
-- 쓸 때: 대표 승인을 받고 이 내용을 새 마이그레이션 파일로 만들어 운영 DB 작업(production-db)으로 반영한다.
-- 회원·메이트·상품·예약·후기 데이터는 지우지 않는다. 기존 칸(대표 직군·대표 행사)이 그대로 있으므로 이전 화면이 바로 작동한다.
-- 1단계에서 새로 고른 다중 연결과 분류 설정은 private.stage1_backup_* 표에 복사해 둔 뒤 정리한다.
-- 새로 만든 분류 행은 지우지 않고, 쓰는 메이트나 상품이 없으면 숨긴다.

create table private.stage1_backup_event_types as table public.event_types;
create table private.stage1_backup_provider_categories as table public.provider_categories;
create table private.stage1_backup_provider_services as table public.provider_services;
create table private.stage1_backup_provider_event_types as table public.provider_event_types;
create table private.stage1_backup_product_version_services as table public.product_version_services;
create table private.stage1_backup_product_version_events as table public.product_version_events;
create table private.stage1_backup_application_slugs as select id, service_slugs, event_slugs from public.provider_applications;
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'private' and tablename like 'stage1_backup_%' loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
end $$;

drop trigger event_types_guard on public.event_types;
drop trigger provider_categories_guard on public.provider_categories;
drop trigger event_types_no_delete on public.event_types;
drop trigger provider_categories_no_delete on public.provider_categories;
drop trigger provider_profiles_sync_service on public.provider_profiles;
drop trigger product_versions_sync_links on public.product_versions;

-- 기존 분류를 예전 이름과 공개 상태로 (이름은 1단계 이름 그대로일 때만)
update public.event_types set is_active = slug in ('wedding', 'birthday', 'corporate', 'other');
update public.event_types e set name = m.old, sort_order = m.ord
  from (values ('wedding', '웨딩', '결혼식', 10), ('birthday', '돌잔치·생일', '돌잔치·생일', 20), ('corporate', '기업 행사', '기업·단체 행사', 30), ('other', '기타 행사', '기타 행사', 40)) m (slug, now_name, old, ord)
 where e.slug = m.slug and e.name = m.now_name;
update public.provider_categories c
   set is_active = c.slug in ('emcee', 'singer', 'photo_video', 'planner', 'studio', 'decoration', 'performance', 'mc', 'event_planner', 'sound_light', 'party', 'etc')
       or exists (select 1 from public.provider_profiles p where p.category_slug = c.slug) or exists (select 1 from public.products p where p.category_slug = c.slug);
update public.provider_categories c set name = m.old, description = m.descr, sort_order = m.ord
  from (values
    ('emcee', '사회자', '웨딩 사회자', '진행 스타일과 실제 영상으로 고르는 사회자', 10),
    ('singer', '축가 가수', '축가·공연', '레퍼토리와 공연 영상으로 고르는 축가 가수', 20),
    ('photo_video', '사진·영상', '사진·영상', '촬영 스타일과 실제 작업물로 고르는 작가', 30),
    ('planner', '웨딩 플래너', '웨딩플래너', '경력과 진행 사례로 고르는 플래너', 40),
    ('studio', '웨딩 스튜디오', '웨딩 스튜디오', '촬영 콘셉트와 공간으로 고르는 스튜디오', 50),
    ('decoration', '플라워·공간 스타일링', '플라워·공간 스타일링', '실제 시공 사진으로 고르는 공간 연출', 60),
    ('performance', '뮤지션', '공연·연주', '연주 영상과 편성으로 고르는 공연팀', 70),
    ('mc', '행사 MC', '행사 MC', '기업 행사와 파티를 이끄는 진행자', 80),
    ('event_planner', '행사 기획자', '행사 기획·연출', '기획부터 현장 운영까지 맡는 전문가', 90),
    ('sound_light', '음향·조명', '음향·조명', '장비와 현장 경험으로 고르는 전문가', 100),
    ('party', '파티·가족 행사', '파티·가족 행사', '돌잔치와 파티를 준비하는 전문가', 110),
    ('etc', '기타 행사 서비스', '기타 행사 서비스', '그 밖에 행사에 필요한 서비스', 900)
  ) m (slug, now_name, old, descr, ord)
 where c.slug = m.slug and c.name = m.now_name;

-- 1단계에서 새로 만들거나 인자가 늘어난 함수 정리
drop function public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean, text[], text[]);
drop function public.provider_create_product(text);
drop function public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text, text[], text[]);
drop function public.public_category_tree(), public.my_provider_categories(), public.provider_set_event_types(text[]), public.admin_category_tree(),
  public.admin_upsert_category(text, text, text, text, text, text, text, text, integer, text, text, boolean), public.admin_set_provider_categories(uuid, text[], text[]), public.admin_provider_categories(uuid);

-- 바뀐 함수를 1단계 이전 내용으로 복원
CREATE OR REPLACE FUNCTION private.product_covers(p_product uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select array_agg(distinct s) from (
    select category_slug as s from public.products where id = p_product
    union
    select pp.category_slug from public.product_team_members t join public.provider_profiles pp on pp.user_id = t.member_id
     where t.product_id = p_product and t.status = 'accepted' and private.provider_is_listable(t.member_id)) x
$function$;

CREATE OR REPLACE FUNCTION private.plan_candidates(p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
 RETURNS TABLE(product_id uuid, provider_id uuid, slug text, covers text[], version_id uuid, starting_price integer, style_hits integer, review_count bigint, rating_avg numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select z.product_id, z.provider_id, z.slug, z.covers, z.version_id, z.starting_price, z.style_hits, z.cnt, z.avg from (
    select x.*, row_number() over (partition by x.category_slug order by x.style_hits desc, x.avg desc nulls last, x.starting_price, x.product_id) as rn from (
      select p.id as product_id, p.provider_id, p.slug, p.category_slug, private.product_covers(p.id) as covers, v.id as version_id, v.starting_price, rv.cnt, rv.avg,
             (select count(*)::integer from unnest(coalesce(p_styles, '{}')) s
               where char_length(btrim(s)) >= 2
                 and (exists (select 1 from unnest(pp.style_tags) t where t ilike '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%')
                      or (v.title || ' ' || v.summary || ' ' || v.description || ' ' || pp.headline || ' ' || pp.bio)
                         ilike '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%')) as style_hits
        from public.products p
        join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
        join public.provider_profiles pp on pp.user_id = p.provider_id
        left join lateral (select count(*) as cnt, round(avg(r.rating), 1) as avg from public.product_reviews r where r.product_id = p.id and not r.is_hidden) rv on true
       where p.status = 'active' and private.provider_is_listable(p.provider_id)
         and p.category_slug = any (p_categories)
         and (p_region = any (v.regions) or '전국' = any (v.regions))
         and (v.event_type_slug is null or v.event_type_slug = p_event_type)
         and v.starting_price is not null
         and p_day >= (now() at time zone 'Asia/Seoul')::date
         and private.product_day_open(p.id, p_day)
    ) x where x.covers <@ p_categories
  ) z where z.rn <= 12
$function$;

CREATE OR REPLACE FUNCTION public.list_event_types()
 RETURNS TABLE(slug text, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.slug, e.name from public.event_types e where e.is_active order by e.sort_order, e.slug
$function$;

CREATE OR REPLACE FUNCTION public.save_provider_application(p_category text, p_display_name text, p_headline text, p_bio text, p_career text, p_regions text[], p_style_tags text[], p_portfolio_url text, p_video_url text, p_instagram text, p_service_intro text, p_consent boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  a record;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if exists (select 1 from public.provider_profiles where user_id = v_user) then
    raise exception '이미 입점한 메이트입니다' using errcode = '22023';
  end if;
  if p_category is not null and not exists (
       select 1 from public.provider_categories where slug = p_category and is_active) then
    raise exception '지원 분야를 확인해 주세요' using errcode = '22023';
  end if;
  select id, status into a from public.provider_applications
   where applicant_id = v_user and status in ('draft', 'submitted', 'reviewing', 'revision_requested') for update;
  if found and a.status not in ('draft', 'revision_requested') then
    raise exception '제출한 지원서는 심사 중에는 고칠 수 없습니다' using errcode = '22023';
  end if;
  if not found then
    insert into public.provider_applications (applicant_id) values (v_user) returning id into v_id;
  else
    v_id := a.id;
  end if;

  update public.provider_applications set
    category_slug = nullif(btrim(coalesce(p_category, '')), ''),
    display_name = btrim(coalesce(p_display_name, '')),
    headline = btrim(coalesce(p_headline, '')),
    bio = btrim(coalesce(p_bio, '')),
    career = btrim(coalesce(p_career, '')),
    regions = coalesce(p_regions, '{}'),
    style_tags = coalesce(p_style_tags, '{}'),
    portfolio_url = nullif(btrim(coalesce(p_portfolio_url, '')), ''),
    video_url = nullif(btrim(coalesce(p_video_url, '')), ''),
    instagram_handle = nullif(btrim(coalesce(p_instagram, '')), ''),
    service_intro = btrim(coalesce(p_service_intro, '')),
    consented_at = case when coalesce(p_consent, false) then coalesce(consented_at, now()) else null end
  where id = v_id;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_provider_application(p_id uuid, p_action text, p_note text)
 RETURNS application_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.provider_applications;
  b public.provider_application_business;
  v_next public.application_status;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_event text;
  v_link text;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select * into a from public.provider_applications where id = p_id for update;
  if not found then
    raise exception '지원서를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  v_link := case when a.kind = 'business_change' then '/provider/business' else '/provider/apply' end;

  if p_action = 'start_review' and a.status = 'submitted' then
    v_next := 'reviewing';
    v_event := 'review_started';
  elsif p_action = 'request_revision' and a.status in ('submitted', 'reviewing') then
    if v_note is null or char_length(v_note) < 5 then
      raise exception '수정 요청 내용을 5자 이상 입력하세요' using errcode = '22023';
    end if;
    v_next := 'revision_requested';
    v_event := 'revision_requested';
  elsif p_action = 'reject' and a.status in ('submitted', 'reviewing') then
    if v_note is null or char_length(v_note) < 5 then
      raise exception '반려 사유를 5자 이상 입력하세요' using errcode = '22023';
    end if;
    v_next := 'rejected';
    v_event := 'rejected';
  elsif p_action = 'approve' and a.status in ('submitted', 'reviewing') then
    perform private.assert_business_ready(a.id, a.applicant_id);
    select * into b from public.provider_application_business where application_id = a.id;
    if b.check_result is null
       or coalesce((b.check_result ->> 'number_matches')::boolean, false) is not true
       or coalesce((b.check_result ->> 'name_matches')::boolean, false) is not true
       or coalesce((b.check_result ->> 'document_ok')::boolean, false) is not true
       or coalesce((b.check_result ->> 'business_status_ok')::boolean, false) is not true then
      raise exception '사업자 확인 항목 4개를 모두 확인해야 승인할 수 있어요' using errcode = '22023';
    end if;
    v_next := 'approved';
    v_event := case when a.kind = 'business_change' then 'change_approved' else 'approved' end;
  else
    raise exception '지금 상태(%)에서는 할 수 없는 작업입니다', a.status using errcode = '22023';
  end if;

  update public.provider_applications
     set status = v_next, review_note = coalesce(v_note, review_note), reviewed_by = auth.uid(), reviewed_at = now()
   where id = a.id;

  if v_next = 'approved' then
    if a.kind = 'new' then
      insert into public.provider_profiles (user_id, category_slug, display_name, headline, bio, regions, career,
                                            style_tags, instagram_handle, verification_level, status, reviewed_by, reviewed_at)
      values (a.applicant_id, a.category_slug, a.display_name, a.headline, a.bio, a.regions, a.career,
              a.style_tags, a.instagram_handle, 'listed', 'approved', auth.uid(), now());
      if a.portfolio_url is not null then
        insert into public.provider_portfolio_items (provider_id, kind, url, title, sort_order)
        values (a.applicant_id, 'case', a.portfolio_url, '포트폴리오', 1);
      end if;
      if a.video_url is not null then
        insert into public.provider_portfolio_items (provider_id, kind, url, title, sort_order)
        values (a.applicant_id, 'video', a.video_url, '소개 영상', 2);
      end if;
    end if;
    begin
      insert into public.provider_business as t
        (user_id, business_type, business_number, legal_name, representative_name, business_address,
         business_region, business_item, document_path, source_application_id, verified_by, verified_at)
      values (a.applicant_id, b.business_type, b.business_number, b.legal_name, b.representative_name, b.business_address,
              b.business_region, b.business_item, b.document_path, a.id, auth.uid(), now())
      on conflict (user_id) do update set
        business_type = excluded.business_type, business_number = excluded.business_number,
        legal_name = excluded.legal_name, representative_name = excluded.representative_name,
        business_address = excluded.business_address, business_region = excluded.business_region,
        business_item = excluded.business_item, document_path = excluded.document_path,
        source_application_id = excluded.source_application_id, verified_by = excluded.verified_by, verified_at = excluded.verified_at;
    exception when unique_violation then
      raise exception '이미 등록된 사업자번호입니다. 중복 여부를 확인해 주세요' using errcode = '22023';
    end;
    if a.kind = 'new' then
      perform private.notify(a.applicant_id, 'provider.approved', '메이트 입점이 승인되었어요',
                             '사업자 확인이 끝났어요. 프로필과 포트폴리오를 다듬어 주세요.', '/provider');
    else
      perform private.notify(a.applicant_id, 'provider.business_changed', '사업자 정보 변경이 승인되었어요',
                             '이제 다시 판매할 수 있어요.', '/provider');
    end if;
  elsif v_next = 'revision_requested' then
    perform private.notify(a.applicant_id, 'provider.revision_requested', '입점 지원서 수정 요청이 있어요', v_note, v_link);
  elsif v_next = 'rejected' then
    perform private.notify(a.applicant_id, 'provider.rejected',
                           case when a.kind = 'business_change' then '사업자 정보 변경이 반려되었어요' else '입점 지원이 반려되었어요' end,
                           v_note, case when a.kind = 'business_change' then '/provider' else '/provider/apply' end);
  end if;

  insert into public.provider_verification_events (user_id, application_id, event, note, actor_id)
  values (a.applicant_id, a.id, v_event, v_note, auth.uid());
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'provider_application.' || p_action, 'provider_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', v_next), v_note);
  return v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_create_product()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_category text;
  v_product uuid;
begin
  if v_user is null or not private.can_sell(v_user) then
    raise exception 'forbidden: 사업자 확인이 끝난 메이트만 상품을 만들 수 있습니다' using errcode = '42501';
  end if;
  if (select count(*) from public.products where provider_id = v_user and status <> 'archived') >= 20 then
    raise exception '진행 중인 상품은 최대 20개까지 만들 수 있어요. 안 쓰는 상품은 보관해 주세요' using errcode = '22023';
  end if;
  select category_slug into v_category from public.provider_profiles where user_id = v_user;
  insert into public.products (provider_id, category_slug) values (v_user, v_category) returning id into v_product;
  insert into public.product_versions (product_id, version_no) values (v_product, 1);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product.create', 'product', v_product, jsonb_build_object('category', v_category));
  return v_product;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_save_product_version(p_version_id uuid, p_title text, p_summary text, p_description text, p_event_type text, p_regions text[], p_starting_price integer, p_price_note text, p_inclusions text[], p_cancellation_policy text, p_options jsonb, p_photos jsonb, p_service_duration text DEFAULT ''::text, p_price_type text DEFAULT 'fixed'::text)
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

CREATE OR REPLACE FUNCTION public.public_list_products(p_category text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, event_type_slug text, event_type_name text, regions text[], starting_price integer, cover_path text, provider_slug text, provider_name text, published_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.event_type_slug, et.name, v.regions,
         v.starting_price, ph.storage_path, pp.slug, pp.display_name, v.reviewed_at
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and (p_category is null or p.category_slug = p_category)
     and (p_event_type is null or v.event_type_slug = p_event_type)
     and (p_region is null or p_region = any (v.regions))
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.public_list_products_open_on(p_day date, p_category text DEFAULT NULL::text, p_limit integer DEFAULT 30)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, starting_price integer, cover_path text, provider_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.starting_price, ph.storage_path, pp.display_name
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p_day is not null
     and p_day >= (now() at time zone 'Asia/Seoul')::date
     and p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and private.product_day_open(p.id, p_day)
     and (p_category is null or p.category_slug = p_category)
   order by p.category_slug, v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 50)
$function$;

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
           and (p_category is null or pp.category_slug = p_category)
           and (p_region is null or p_region = any (pp.regions))
         order by 2 desc, 3 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_get_provider(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.customer_save_event_plan(p_event_type text, p_day date, p_region text, p_categories text[], p_items jsonb, p_budget integer DEFAULT NULL::integer, p_venue text DEFAULT ''::text, p_styles text[] DEFAULT '{}'::text[], p_note text DEFAULT ''::text, p_ask_providers boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_cats text[];
  v_styles text[];
  v_note text := btrim(coalesce(p_note, ''));
  v_id uuid;
  v_items jsonb;
  i record;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then raise exception '이용할 수 없는 계정이에요' using errcode = '42501'; end if;
  if not exists (select 1 from public.event_types where slug = p_event_type and is_active) then raise exception '행사 종류를 골라 주세요' using errcode = '22023'; end if;
  if p_day is null or p_day < v_today or p_day > v_today + 365 then raise exception '오늘부터 1년 안의 날짜를 골라 주세요' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_region, ''))) not between 1 and 20 then raise exception '지역을 골라 주세요' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct c), '{}') into v_cats from unnest(coalesce(p_categories, '{}')) c;
  if cardinality(v_cats) not between 1 and 5 or (select count(*) from public.provider_categories where slug = any (v_cats) and is_active) <> cardinality(v_cats) then
    raise exception '필요한 서비스를 1~5개 골라 주세요' using errcode = '22023';
  end if;
  if p_budget is not null and p_budget not between 10000 and 1000000000 then raise exception '예산은 1만 원 이상으로 적어 주세요' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_venue, ''))) > 100 then raise exception '장소는 100자까지 적을 수 있어요' using errcode = '22023'; end if;
  if char_length(v_note) > 500 then raise exception '요청사항은 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  if v_note ~ '01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}' or v_note ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    raise exception '요청사항에는 전화번호나 이메일을 적지 말아 주세요. 연락처는 예약이 확정된 뒤 나눌 수 있어요' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct left(btrim(s), 20)), '{}') into v_styles from unnest(coalesce(p_styles, '{}')) s where btrim(s) <> '';
  if cardinality(v_styles) > 5 then raise exception '분위기는 5개까지 고를 수 있어요' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('event_plan:' || v_user::text, 0));
  if (select count(*) from public.event_plans where customer_id = v_user and status = 'open' and event_day >= v_today) >= 10 then
    raise exception '진행 중인 행사 구성은 10개까지 저장할 수 있어요' using errcode = '22023';
  end if;
  v_items := private.check_plan_selection(p_items, p_event_type, p_day, btrim(p_region), v_cats, v_styles);
  insert into public.event_plans (customer_id, event_type_slug, event_day, region, venue, budget, categories, styles, note, selection)
  values (v_user, p_event_type, p_day, btrim(p_region), btrim(coalesce(p_venue, '')), p_budget, v_cats, v_styles, v_note, v_items) returning id into v_id;
  if coalesce(p_ask_providers, false) then
    if (select count(distinct plan_id) from public.event_plan_invites n join public.event_plans e on e.id = n.plan_id
         where e.customer_id = v_user and n.created_at > now() - interval '1 day') >= 5 then
      raise exception '참여 가능 여부는 하루 5번까지 물어볼 수 있어요' using errcode = '54000';
    end if;
    for i in select c.product_id, c.provider_id from private.plan_candidates(p_event_type, p_day, btrim(p_region), v_cats, v_styles) c where c.provider_id <> v_user loop
      insert into public.event_plan_invites (plan_id, provider_id, product_id) values (v_id, i.provider_id, i.product_id);
    end loop;
    perform private.notify(d.provider_id, 'event_plan.invited', '참여할 수 있는 행사가 있어요', to_char(p_day, 'YYYY-MM-DD') || ' · ' || btrim(p_region), '/provider/events')
       from (select distinct provider_id from public.event_plan_invites where plan_id = v_id) d;
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'event_plan.save', 'event_plan', v_id, jsonb_build_object('event_day', p_day, 'categories', to_jsonb(v_cats), 'asked', coalesce(p_ask_providers, false)));
  return v_id;
end;
$function$;

revoke all on function public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean), public.provider_create_product(),
  public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean), public.provider_create_product(),
  public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text) to authenticated;

-- 연결 표·칸 정리 (내용은 위 백업 표에 있다)
drop table public.provider_services, public.provider_event_types, public.product_version_services, public.product_version_events;
drop function private.product_covers(uuid, uuid, text[]), private.guard_category(), private.sync_provider_service(), private.sync_product_version_links(), private.guard_product_version_links(),
  private.event_open(text), private.service_open(text), private.event_selectable(text), private.service_selectable(text), private.service_family(text), private.event_family(text),
  private.clean_services(text[], integer, text[]), private.clean_events(text[], text[]);
alter table public.provider_applications drop column service_slugs, drop column event_slugs;
alter table public.event_types drop column parent_slug, drop column name_en, drop column description, drop column icon, drop column image_path, drop column status, drop column created_at, drop column updated_at;
alter table public.provider_categories drop column parent_slug, drop column name_en, drop column icon, drop column image_path, drop column status, drop column extra_docs, drop column created_at, drop column updated_at;
-- 카테고리 사진 저장소(category-images)는 파일이 있을 수 있어 남긴다. 새로 올리는 권한만 거둔다
drop policy category_images_insert_admin on storage.objects;
