-- 입점 지원서 줄이기 (D-081, 대표 지시 2027-01-02)
--  ① 지원자는 직군, 활동 이름, 지역, 소개, 사진·영상, 사업자등록번호, 사업자등록증만 낸다.
--  ② 상호, 대표자, 주소처럼 사업자등록증에 적힌 내용은 운영팀이 심사하면서 옮겨 적는다.
--  ③ 영상을 올리는 저장소를 더한다 (영상 1개 50MB까지).
-- 예전 칸과 예전 함수는 지우지 않는다. 이미 낸 지원서와 지금 사이트도 그대로 쓸 수 있다.
-- 되돌리기: docs/rollback/short_application_down.sql

-- 1. 지원서에 올린 사진·영상 주소 ------------------------------------------------------
alter table public.provider_applications add column work_urls text[] not null default '{}' check (cardinality(work_urls) <= 11);
-- 업태·종목은 더 받지 않는다 (파일로 확인한다)
alter table public.provider_business drop constraint provider_business_business_item_check;
alter table public.provider_business add constraint provider_business_business_item_check check (char_length(business_item) <= 100);

-- 2. 영상 저장소 (사진은 기존 product-photos 를 쓴다) ----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mate-videos', 'mate-videos', true, 52428800, array['video/mp4', 'video/quicktime'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
create policy mate_videos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'mate-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy mate_videos_select_own on storage.objects for select to authenticated
  using (bucket_id = 'mate-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy mate_videos_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'mate-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 3. 지원자 함수 ------------------------------------------------------------------------
-- 지원서를 한 번에 임시 저장한다. 더 받지 않는 칸에 예전에 적어 둔 내용은 지우지 않는다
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

-- 제출할 때: 번호와 사업자등록증이 있고, 이미 쓰이는 번호가 아닌지
create function private.assert_business_sent(p_app uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.provider_application_business;
begin
  select * into b from public.provider_application_business where application_id = p_app;
  if b.business_number is null or not private.is_valid_business_number(b.business_number) then
    raise exception '사업자등록번호를 정확히 입력해 주세요' using errcode = '22023';
  end if;
  if b.document_path is null then
    raise exception '사업자등록증 파일을 올려 주세요. 사업자등록이 없으면 입점할 수 없습니다' using errcode = '22023';
  end if;
  if exists (select 1 from public.provider_business x where x.business_number = b.business_number and x.user_id <> p_user)
     or exists (select 1 from public.provider_application_business x
                  join public.provider_applications a on a.id = x.application_id
                 where x.business_number = b.business_number and a.applicant_id <> p_user
                   and a.status in ('submitted', 'reviewing', 'revision_requested')) then
    raise exception '이미 등록되었거나 심사 중인 사업자입니다. 운영팀에 문의해 주세요' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.assert_business_sent(uuid, uuid) from public, anon, authenticated;

-- 승인할 때: 운영팀이 옮겨 적은 내용까지 모두 있는지
create or replace function private.assert_business_ready(p_app uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.provider_application_business;
begin
  select * into b from public.provider_application_business where application_id = p_app;
  if b.business_type is null then raise exception '사업자 유형(개인사업자·법인사업자)을 선택해 주세요' using errcode = '22023'; end if;
  if char_length(b.legal_name) < 1 then raise exception '상호(법인명)를 입력해 주세요' using errcode = '22023'; end if;
  if char_length(b.representative_name) < 1 then raise exception '대표자명을 입력해 주세요' using errcode = '22023'; end if;
  if char_length(b.business_address) < 5 then raise exception '사업장 주소를 입력해 주세요' using errcode = '22023'; end if;
  if b.business_region is null then raise exception '사업장 지역(시·도)을 선택해 주세요' using errcode = '22023'; end if;
  perform private.assert_business_sent(p_app, p_user);
end;
$$;

CREATE OR REPLACE FUNCTION public.submit_provider_application()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  a public.provider_applications;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select * into a from public.provider_applications
   where applicant_id = v_user and kind = 'new' and status in ('draft', 'revision_requested') for update;
  if not found then
    raise exception '제출할 지원서가 없습니다' using errcode = 'P0002';
  end if;
  if a.category_slug is null then raise exception '지원 분야를 선택하세요' using errcode = '22023'; end if;
  if char_length(a.display_name) < 2 then raise exception '활동 이름을 2자 이상 입력하세요' using errcode = '22023'; end if;
  if char_length(a.bio) < 20 then raise exception '소개를 20자 이상 입력하세요' using errcode = '22023'; end if;
  if cardinality(a.work_urls) = 0 and a.portfolio_url is null and a.video_url is null and a.instagram_handle is null then
    raise exception '작업 사진이나 영상을 하나 이상 올려 주세요' using errcode = '22023';
  end if;
  if a.consented_at is null then raise exception '개인정보·제출 자료 이용에 동의해 주세요' using errcode = '22023'; end if;
  perform private.assert_business_sent(a.id, v_user);

  update public.provider_applications set status = 'submitted', submitted_at = now() where id = a.id;
  insert into public.provider_verification_events (user_id, application_id, event, actor_id)
  values (v_user, a.id, 'submitted', v_user);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider_application.submit', 'provider_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', 'submitted'));
end;
$function$;

-- 4. 관리자 함수 ------------------------------------------------------------------------
-- 주소 앞부분으로 시·도를 안다
create function private.region_of_address(p_address text)
returns text
language sql
immutable
set search_path = ''
as $$
  select r.short from (values
    ('서울', '서울'), ('부산', '부산'), ('대구', '대구'), ('인천', '인천'), ('광주', '광주'), ('대전', '대전'), ('울산', '울산'), ('세종', '세종'),
    ('경기', '경기'), ('강원', '강원'), ('충북|충청북도', '충북'), ('충남|충청남도', '충남'), ('전북|전라북도', '전북'), ('전남|전라남도', '전남'),
    ('경북|경상북도', '경북'), ('경남|경상남도', '경남'), ('제주', '제주')
  ) r(names, short) where btrim(coalesce(p_address, '')) ~ ('^(' || r.names || ')') limit 1
$$;
revoke all on function private.region_of_address(text) from public, anon, authenticated;

-- 사업자등록증을 보고 옮겨 적으면서 확인 4항목을 함께 기록한다
create function public.admin_check_business(
  p_id uuid, p_type text, p_legal_name text, p_representative text, p_address text,
  p_number_matches boolean, p_name_matches boolean, p_document_ok boolean, p_status_ok boolean, p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.application_status;
  v_region text := private.region_of_address(p_address);
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select status into v_status from public.provider_applications where id = p_id for update;
  if v_status is null then raise exception '지원서를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v_status not in ('submitted', 'reviewing') then
    raise exception '심사 중인 지원서만 확인 항목을 기록할 수 있습니다' using errcode = '22023';
  end if;
  if coalesce(p_type, '') not in ('individual', 'corporate') then
    raise exception '개인사업자인지 법인사업자인지 선택해 주세요' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_legal_name, ''))) > 100 or char_length(btrim(coalesce(p_representative, ''))) > 50
     or char_length(btrim(coalesce(p_address, ''))) > 200 then
    raise exception '사업자 정보의 글자 수를 확인해 주세요' using errcode = '22023';
  end if;
  if v_region is null then
    raise exception '주소를 서울, 경기처럼 시·도부터 적어 주세요' using errcode = '22023';
  end if;
  update public.provider_application_business set
    business_type = p_type, legal_name = btrim(coalesce(p_legal_name, '')), representative_name = btrim(coalesce(p_representative, '')),
    business_address = btrim(p_address), business_region = v_region
  where application_id = p_id;
  perform public.admin_record_business_check(p_id, p_number_matches, p_name_matches, p_document_ok, p_status_ok, p_note);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (auth.uid(), 'admin', 'provider_application.business_details', 'provider_application', p_id,
          jsonb_build_object('fields', array['business_type', 'legal_name', 'representative_name', 'business_address']));
end;
$$;
revoke all on function public.admin_check_business(uuid, text, text, text, text, boolean, boolean, boolean, boolean, text) from public, anon;
grant execute on function public.admin_check_business(uuid, text, text, text, text, boolean, boolean, boolean, boolean, text) to authenticated;

-- 심사: 승인하면 지원서의 사진·영상이 작업 사진으로 옮겨 간다. 나머지는 그대로다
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

-- 5. 탈퇴 정리: 지원서의 사진·영상 주소도 지운다 ------------------------------------------------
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
      portfolio_url = null, video_url = null, instagram_handle = null, service_intro = '', work_urls = '{}',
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
