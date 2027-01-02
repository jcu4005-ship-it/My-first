-- 입점 지원서의 첫 상품 (D-084, 대표 지시 2027-01-02)
--  지원서에 상품 이름, 시작 가격, 취소 정책을 함께 받고, 입점을 승인하면 그 상품도 바로 공개한다.
--  소개, 지역, 행사, 작업 사진은 지원서에 적은 것을 쓴다. 웨딩홀은 식대와 대관료가 따로 있어 승인 뒤에 상품을 만든다.
--  예약은 지금처럼 메이트가 날짜를 열어야 들어온다.
-- 기존 자료는 바꾸지 않는다. 상품 칸이 비어 있는 지원서는 예전처럼 메이트만 승인된다.
-- 되돌리기: docs/rollback/first_product_down.sql

alter table public.provider_applications
  add column product_title text not null default '' check (char_length(product_title) <= 60),
  add column product_price integer check (product_price between 0 and 100000000),
  add column product_policy text not null default '' check (char_length(product_policy) <= 1000);

drop function public.save_mate_application(text, text, text, text[], text[], text, text, boolean, text, text, text);
CREATE OR REPLACE FUNCTION public.save_mate_application(p_category text, p_display_name text, p_bio text, p_regions text[], p_works text[], p_number text, p_document_path text, p_consent boolean, p_legal_name text DEFAULT NULL::text, p_representative text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_product_title text DEFAULT NULL::text, p_product_price integer DEFAULT NULL::integer, p_product_policy text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if char_length(btrim(coalesce(p_product_title, ''))) > 60 or char_length(btrim(coalesce(p_product_policy, ''))) > 1000 or coalesce(p_product_price, 0) not between 0 and 100000000 then
    raise exception '상품 이름, 가격, 취소 정책을 확인해 주세요' using errcode = '22023';
  end if;
  update public.provider_applications set work_urls = v_works,
    product_title = coalesce(btrim(p_product_title), product_title),
    product_price = case when p_product_title is null then product_price else p_product_price end, -- 상품 칸을 보내지 않는 예전 화면이면 그대로 둔다
    product_policy = coalesce(btrim(p_product_policy), product_policy)
   where id = v_id;
  select * into b from public.provider_application_business where application_id = v_id;
  -- 사업자 유형은 번호 가운데 두 자리로 고른다. 같은 번호면 운영팀이 고친 유형을 그대로 둔다
  perform private.write_application_business(v_id, v_user,
    case when b.business_type is not null and b.business_number is not distinct from nullif(v_num, '') then b.business_type else private.business_type_of(v_num) end,
    p_number, coalesce(p_legal_name, b.legal_name), coalesce(p_representative, b.representative_name),
    coalesce(p_address, b.business_address), case when p_address is null then b.business_region else private.region_of_address(p_address) end,
    b.business_item, p_document_path);
  return v_id;
end;
$function$;
revoke all on function public.save_mate_application(text, text, text, text[], text[], text, text, boolean, text, text, text, text, integer, text) from public, anon;
grant execute on function public.save_mate_application(text, text, text, text[], text[], text, text, boolean, text, text, text, text, integer, text) to authenticated;

-- 승인한 지원서의 첫 상품을 만들어 공개한다. 칸이나 사진이 모자라면 만들지 않는다 (승인은 그대로 된다)
create function private.open_first_product(p_app uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.provider_applications;
  v_photos text[];
  v_intro text;
  v_product uuid;
  v_version uuid;
begin
  select * into a from public.provider_applications where id = p_app;
  v_photos := array(select split_part(u, '/object/public/product-photos/', 2) from unnest(a.work_urls) with ordinality w(u, n)
                     where u ~ '/object/public/product-photos/' order by n limit 8);
  if a.category_slug = 'wedding_hall' or char_length(a.product_title) < 2 or coalesce(a.product_price, 0) = 0 or char_length(a.product_policy) < 10
     or char_length(a.bio) < 20 or cardinality(a.regions) = 0 or cardinality(a.event_slugs) = 0 or cardinality(v_photos) = 0
     or not private.can_sell(a.applicant_id) or exists (select 1 from public.products where provider_id = a.applicant_id) then
    return false;
  end if;
  v_intro := btrim(regexp_replace(a.bio, '\s+', ' ', 'g'));
  v_intro := coalesce(substring(v_intro from '^.{4,78}?[.!?](?=\s|$)'), case when char_length(v_intro) > 80 then left(v_intro, 79) || '…' else v_intro end);

  insert into public.products (provider_id, category_slug) values (a.applicant_id, a.category_slug) returning id into v_product;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
  values (v_product, 1, a.product_title, v_intro, a.bio, case when 'wedding' = any (a.event_slugs) then 'wedding' else a.event_slugs[1] end,
          a.regions, a.product_price, a.product_policy) returning id into v_version;
  insert into public.product_version_events (version_id, event_slug) select v_version, s from unnest(a.event_slugs) s on conflict do nothing;
  insert into public.product_version_photos (version_id, position, storage_path) select v_version, n - 1, p from unnest(v_photos) with ordinality t(p, n);
  update public.product_versions set status = 'submitted', submitted_at = a.submitted_at where id = v_version;
  update public.product_versions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = v_version;
  update public.products set published_version_id = v_version where id = v_product;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'product_version.approve', 'product_version', v_version, jsonb_build_object('status', 'submitted'),
          jsonb_build_object('status', 'approved', 'product_id', v_product, 'version_no', 1, 'application_id', a.id), '입점 승인과 함께 공개');
  return true;
end;
$$;
revoke all on function private.open_first_product(uuid) from public, anon, authenticated;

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
  v_first boolean := false; -- 첫 상품도 함께 공개했는지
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
      insert into public.provider_services (user_id, category_slug) select a.applicant_id, s from unnest(a.service_slugs) s on conflict do nothing;
      insert into public.provider_event_types (user_id, event_slug) select a.applicant_id, s from unnest(a.event_slugs) s on conflict do nothing;
      if a.portfolio_url is not null then
        insert into public.provider_portfolio_items (provider_id, kind, url, title, sort_order)
        values (a.applicant_id, 'case', a.portfolio_url, '포트폴리오', 1);
      end if;
      if a.video_url is not null then
        insert into public.provider_portfolio_items (provider_id, kind, url, title, sort_order)
        values (a.applicant_id, 'video', a.video_url, '소개 영상', 2);
      end if;
      -- 지원서에 올린 사진과 영상은 승인과 함께 작업 사진이 된다
      insert into public.provider_portfolio_items (provider_id, kind, url, sort_order)
      select a.applicant_id, case when w.u ~ '\.(mp4|mov)$' then 'video' else 'photo' end, w.u, w.n + 2
        from unnest(a.work_urls) with ordinality w(u, n);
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
      v_first := private.open_first_product(a.id);
      perform private.notify(a.applicant_id, 'provider.approved', '메이트 입점이 승인되었어요',
                             case when v_first then '첫 상품도 함께 공개되었어요. 예약 받을 날짜를 열어 주세요.' else '사업자 확인이 끝났어요. 상품을 올리면 예약을 받을 수 있어요.' end,
                             case when v_first then '/provider/schedule' else '/provider/products' end);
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

CREATE OR REPLACE FUNCTION private.notify_admins_product_submitted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted'
     -- 입점 승인과 함께 운영팀이 여는 첫 상품은 심사할 것이 없으니 알리지 않는다
     and (auth.uid() is null or exists (select 1 from public.products where id = new.product_id and provider_id = auth.uid())) then
    perform private.notify_admins('admin.product_submitted', '상품 심사 요청이 들어왔어요', left(new.title, 60), '/admin/products');
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.on_member_withdrawn_provider()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.provider_applications set
      display_name = '', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      portfolio_url = null, video_url = null, instagram_handle = null, service_intro = '', work_urls = '{}', product_title = '', product_price = null, product_policy = '',
      status = case when status in ('draft', 'submitted', 'reviewing', 'revision_requested') then 'rejected'::public.application_status else status end,
      review_note = case when status in ('draft', 'submitted', 'reviewing', 'revision_requested') then '회원 탈퇴' else review_note end
    where applicant_id = new.id;
    delete from public.provider_application_business
     where application_id in (select id from public.provider_applications where applicant_id = new.id);
    delete from public.provider_business where user_id = new.id;
    delete from public.provider_portfolio_items where provider_id = new.id;
    update public.provider_profiles set
      display_name = '탈퇴한 메이트', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      instagram_handle = null, status = 'suspended'
    where user_id = new.id;
  end if;
  return new;
end;
$function$;
