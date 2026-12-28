-- ============================================================================
-- 사업자 메이트 입점·검증
--  - 사업자등록이 있는 개인·법인사업자만 입점할 수 있도록 입점 지원서에 사업자 정보·증빙을 추가
--  - 추가만 한다: 기존 테이블·데이터는 지우거나 바꾸지 않는다 (provider_applications에 kind 열 하나만 추가)
--  - 사업자 정보는 직접 읽기 권한을 아무에게도 주지 않고(RLS + 권한 없음) DB 함수로만 다룬다
--  - 사업자등록번호: 숫자 정규화 + 체크섬 검증, 화면은 가려서 보여 주고 관리자 원문 열람은 사유 필수 + 감사 기록
--  - 증빙 파일은 비공개 저장소(business-docs): 본인 폴더만 올리기·보기, 관리자는 2단계 인증 후에만 보기
--  - "제출됨"과 "운영팀 확인 완료"를 구분: 승인하려면 관리자가 확인 항목 4개를 모두 확인해야 한다
--  - 판매 권한은 private.can_sell() 한 곳에서 판단 (승인 + 사업자 확인 + 활동 중 + 정보 변경 중 아님)
-- ============================================================================

-- 1. 번호 검증·가림 -----------------------------------------------------------
create function private.is_valid_business_number(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  w int[] := array[1, 3, 7, 1, 3, 7, 1, 3, 5];
  s int := 0;
  i int;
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

create function private.mask_business_number(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p is null or p = '' then p else left(p, 3) || '-**-*****' end
$$;
revoke all on function private.is_valid_business_number(text) from public, anon, authenticated;
revoke all on function private.mask_business_number(text) from public, anon, authenticated;

-- 2. 지원서 종류 (신규 입점 / 사업자 정보 변경) ---------------------------------------
alter table public.provider_applications
  add column kind text not null default 'new' check (kind in ('new', 'business_change'));

-- 3. 테이블 --------------------------------------------------------------------
-- 3-1. 지원서에 붙는 사업자 정보 (심사 대상)
create table public.provider_application_business (
  application_id uuid primary key references public.provider_applications (id) on delete cascade,
  business_type text check (business_type is null or business_type in ('individual', 'corporate')),
  business_number text check (business_number is null or business_number ~ '^[0-9]{10}$'),
  legal_name text not null default '' check (char_length(legal_name) <= 100),
  representative_name text not null default '' check (char_length(representative_name) <= 50),
  business_address text not null default '' check (char_length(business_address) <= 200),
  business_region text check (business_region is null or business_region in
    ('서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주')),
  business_item text not null default '' check (char_length(business_item) <= 100),
  document_path text check (document_path is null or char_length(document_path) <= 300),
  check_result jsonb,
  checked_by uuid references public.profiles (id),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger provider_application_business_set_updated_at before update on public.provider_application_business
  for each row execute function private.set_updated_at();
alter table public.provider_application_business enable row level security;
revoke all on public.provider_application_business from public, anon, authenticated;

-- 3-2. 확인이 끝난 사업자 정보 (같은 사업자번호는 한 메이트만)
create table public.provider_business (
  user_id uuid primary key references public.provider_profiles (user_id) on delete cascade,
  business_type text not null check (business_type in ('individual', 'corporate')),
  business_number text not null unique check (business_number ~ '^[0-9]{10}$'),
  legal_name text not null check (char_length(legal_name) between 1 and 100),
  representative_name text not null check (char_length(representative_name) between 1 and 50),
  business_address text not null check (char_length(business_address) between 1 and 200),
  business_region text not null,
  business_item text not null check (char_length(business_item) between 1 and 100),
  document_path text not null,
  source_application_id uuid references public.provider_applications (id),
  verified_by uuid not null references public.profiles (id),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger provider_business_set_updated_at before update on public.provider_business
  for each row execute function private.set_updated_at();
alter table public.provider_business enable row level security;
revoke all on public.provider_business from public, anon, authenticated;

-- 3-3. 심사·검증 이력 (추가만 가능)
create table public.provider_verification_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete restrict,
  application_id uuid references public.provider_applications (id),
  event text not null check (event in ('submitted', 'review_started', 'business_checked', 'revision_requested',
                                       'rejected', 'approved', 'change_submitted', 'change_approved')),
  note text check (note is null or char_length(note) <= 1000),
  actor_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index provider_verification_events_user_idx on public.provider_verification_events (user_id, created_at);
create trigger provider_verification_events_append_only
  before update or delete on public.provider_verification_events
  for each row execute function private.block_mutation();
alter table public.provider_verification_events enable row level security;
revoke all on public.provider_verification_events from public, anon, authenticated;

-- 4. 판매 권한 · 공개 조건 ------------------------------------------------------
create function private.has_verified_business(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.provider_business where user_id = p_user)
$$;
grant execute on function private.has_verified_business(uuid) to anon, authenticated;

create function private.can_sell(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.provider_profiles where user_id = p_user and status = 'approved')
     and exists (select 1 from public.provider_business where user_id = p_user)
     and exists (select 1 from public.profiles where id = p_user and status = 'active')
     and not exists (select 1 from public.provider_applications
                      where applicant_id = p_user and kind = 'business_change'
                        and status in ('submitted', 'reviewing', 'revision_requested'))
$$;
grant execute on function private.can_sell(uuid) to anon, authenticated;

create function public.my_can_sell()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_sell(auth.uid())
$$;

-- 공개 프로필: 승인 + 사업자 확인이 끝난 메이트만 보인다 (본인·관리자는 항상)
drop policy provider_profiles_select on public.provider_profiles;
create policy provider_profiles_select on public.provider_profiles
  for select to anon, authenticated
  using (
    (status = 'approved' and (select private.has_verified_business(user_id)))
    or user_id = (select auth.uid())
    or (select private.is_admin())
  );

-- 5. 저장소 (비공개 버킷) -------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-docs', 'business-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy business_docs_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'business-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy business_docs_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'business-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy business_docs_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'business-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy business_docs_select_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'business-docs' and (select private.is_admin()));

-- 6. 내부 도우미 ---------------------------------------------------------------
-- 지원서의 사업자 정보 저장 (임시 저장 허용: 빈 칸 가능, 번호는 입력했다면 체크섬까지 확인)
create function private.write_application_business(
  p_app uuid, p_user uuid, p_type text, p_number text, p_legal_name text, p_rep text,
  p_address text, p_region text, p_item text, p_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := nullif(btrim(coalesce(p_type, '')), '');
  v_num text := regexp_replace(coalesce(p_number, ''), '[^0-9]', '', 'g');
  v_region text := nullif(btrim(coalesce(p_region, '')), '');
  v_path text := nullif(btrim(coalesce(p_path, '')), '');
begin
  if v_type is not null and v_type not in ('individual', 'corporate') then
    raise exception '사업자 유형을 확인해 주세요' using errcode = '22023';
  end if;
  if v_num <> '' and not private.is_valid_business_number(v_num) then
    raise exception '사업자등록번호를 확인해 주세요 (숫자 10자리)' using errcode = '22023';
  end if;
  if v_region is not null and v_region not in
     ('서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주') then
    raise exception '사업장 지역을 확인해 주세요' using errcode = '22023';
  end if;
  if v_path is not null and v_path !~ ('^' || p_user::text || '/[A-Za-z0-9._-]{1,100}\.(pdf|jpg|jpeg|png)$') then
    raise exception '증빙 파일 위치를 확인해 주세요' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_legal_name, ''))) > 100 or char_length(btrim(coalesce(p_rep, ''))) > 50
     or char_length(btrim(coalesce(p_address, ''))) > 200 or char_length(btrim(coalesce(p_item, ''))) > 100 then
    raise exception '사업자 정보의 글자 수를 확인해 주세요' using errcode = '22023';
  end if;

  insert into public.provider_application_business as t
    (application_id, business_type, business_number, legal_name, representative_name,
     business_address, business_region, business_item, document_path)
  values (p_app, v_type, nullif(v_num, ''), btrim(coalesce(p_legal_name, '')), btrim(coalesce(p_rep, '')),
          btrim(coalesce(p_address, '')), v_region, btrim(coalesce(p_item, '')), v_path)
  on conflict (application_id) do update set
    business_type = excluded.business_type,
    business_number = excluded.business_number,
    legal_name = excluded.legal_name,
    representative_name = excluded.representative_name,
    business_address = excluded.business_address,
    business_region = excluded.business_region,
    business_item = excluded.business_item,
    document_path = coalesce(excluded.document_path, t.document_path),
    -- 내용이 바뀌면 이전 확인 결과는 무효
    check_result = null, checked_by = null, checked_at = null;
end;
$$;
revoke all on function private.write_application_business(uuid, uuid, text, text, text, text, text, text, text, text) from public, anon, authenticated;

-- 제출·승인 때 모든 항목이 갖춰졌는지, 이미 쓰이는 번호가 아닌지 확인
create function private.assert_business_ready(p_app uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.provider_application_business;
begin
  select * into b from public.provider_application_business where application_id = p_app;
  if not found or b.business_type is null then
    raise exception '사업자 유형(개인사업자·법인사업자)을 선택해 주세요' using errcode = '22023';
  end if;
  if b.business_number is null or not private.is_valid_business_number(b.business_number) then
    raise exception '사업자등록번호를 정확히 입력해 주세요' using errcode = '22023';
  end if;
  if char_length(b.legal_name) < 1 then raise exception '상호(법인명)를 입력해 주세요' using errcode = '22023'; end if;
  if char_length(b.representative_name) < 1 then raise exception '대표자명을 입력해 주세요' using errcode = '22023'; end if;
  if char_length(b.business_address) < 5 then raise exception '사업장 주소를 입력해 주세요' using errcode = '22023'; end if;
  if b.business_region is null then raise exception '사업장 지역(시·도)을 선택해 주세요' using errcode = '22023'; end if;
  if char_length(b.business_item) < 1 then raise exception '업태·종목을 입력해 주세요' using errcode = '22023'; end if;
  if b.document_path is null then
    raise exception '사업자등록증 파일을 올려 주세요. 사업자등록이 없으면 입점할 수 없어요' using errcode = '22023';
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
revoke all on function private.assert_business_ready(uuid, uuid) from public, anon, authenticated;

-- 7. 지원자 함수 ---------------------------------------------------------------
-- 신규 입점 지원서의 사업자 정보 저장 (먼저 save_provider_application으로 지원서를 만들어 둔다)
create function public.save_provider_business(
  p_type text, p_number text, p_legal_name text, p_representative text,
  p_address text, p_region text, p_item text, p_document_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  a record;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select id into a from public.provider_applications
   where applicant_id = v_user and kind = 'new' and status in ('draft', 'revision_requested') for update;
  if not found then
    raise exception '먼저 입점 지원서를 임시 저장해 주세요' using errcode = 'P0002';
  end if;
  perform private.write_application_business(a.id, v_user, p_type, p_number, p_legal_name, p_representative,
                                             p_address, p_region, p_item, p_document_path);
end;
$$;

-- 내 지원서에 붙은 사업자 정보 (본인 것만, 입력 화면 채우기용)
create function public.my_provider_application_business()
returns table (
  application_id uuid, kind text, business_type text, business_number text, legal_name text,
  representative_name text, business_address text, business_region text, business_item text, document_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.kind, b.business_type, b.business_number, b.legal_name, b.representative_name,
         b.business_address, b.business_region, b.business_item, b.document_path
    from public.provider_applications a
    join public.provider_application_business b on b.application_id = a.id
   where a.applicant_id = auth.uid()
   order by (a.status in ('draft', 'submitted', 'reviewing', 'revision_requested')) desc, a.created_at desc
   limit 1
$$;

-- 내 확인된 사업자 정보 (번호는 가려서)
create function public.my_provider_business()
returns table (
  business_type text, masked_number text, legal_name text, business_region text, verified_at timestamptz,
  can_sell boolean, change_pending boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.business_type, private.mask_business_number(b.business_number), b.legal_name, b.business_region, b.verified_at,
         private.can_sell(b.user_id),
         exists (select 1 from public.provider_applications a
                  where a.applicant_id = b.user_id and a.kind = 'business_change'
                    and a.status in ('submitted', 'reviewing', 'revision_requested'))
    from public.provider_business b
   where b.user_id = auth.uid()
$$;

-- 제출: 기존 규칙 + 사업자 정보 완비 확인
create or replace function public.submit_provider_application()
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  if char_length(a.headline) < 5 then raise exception '한 줄 소개를 5자 이상 입력하세요' using errcode = '22023'; end if;
  if char_length(a.bio) < 20 then raise exception '자기소개를 20자 이상 입력하세요' using errcode = '22023'; end if;
  if char_length(a.career) < 20 then raise exception '경력을 20자 이상 적어 주세요' using errcode = '22023'; end if;
  if a.portfolio_url is null and a.video_url is null and a.instagram_handle is null then
    raise exception '작품을 확인할 수 있는 링크(포트폴리오·영상·인스타그램) 중 하나는 꼭 필요해요' using errcode = '22023';
  end if;
  if char_length(a.service_intro) < 20 then raise exception '제공하려는 서비스를 20자 이상 적어 주세요' using errcode = '22023'; end if;
  if a.consented_at is null then raise exception '개인정보·제출 자료 이용에 동의해 주세요' using errcode = '22023'; end if;
  perform private.assert_business_ready(a.id, v_user);

  update public.provider_applications set status = 'submitted', submitted_at = now() where id = a.id;
  insert into public.provider_verification_events (user_id, application_id, event, actor_id)
  values (v_user, a.id, 'submitted', v_user);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider_application.submit', 'provider_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', 'submitted'));
end;
$$;

-- 사업자 정보 변경 신청: 승인된 메이트가 낸다. 심사가 끝날 때까지 새 판매는 멈추고(can_sell), 이미 확정된 예약은 그대로 둔다
create function public.submit_provider_business_change(
  p_type text, p_number text, p_legal_name text, p_representative text,
  p_address text, p_region text, p_item text, p_document_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  prof public.provider_profiles;
  a record;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select * into prof from public.provider_profiles where user_id = v_user and status = 'approved';
  if not found then
    raise exception '승인된 전문가만 사업자 정보 변경을 신청할 수 있습니다' using errcode = '42501';
  end if;
  select id, kind, status into a from public.provider_applications
   where applicant_id = v_user and status in ('draft', 'submitted', 'reviewing', 'revision_requested') for update;
  if found and not (a.kind = 'business_change' and a.status = 'revision_requested') then
    raise exception '진행 중인 신청이 있어요. 결과가 나온 뒤에 다시 신청해 주세요' using errcode = '22023';
  end if;
  if found then
    v_id := a.id;
  else
    insert into public.provider_applications
      (applicant_id, kind, status, category_slug, display_name, headline, bio, career, regions, style_tags,
       instagram_handle, consented_at, submitted_at)
    values (v_user, 'business_change', 'draft', prof.category_slug, prof.display_name, prof.headline, prof.bio,
            prof.career, prof.regions, prof.style_tags, prof.instagram_handle, now(), null)
    returning id into v_id;
  end if;
  perform private.write_application_business(v_id, v_user, p_type, p_number, p_legal_name, p_representative,
                                             p_address, p_region, p_item, p_document_path);
  perform private.assert_business_ready(v_id, v_user);
  update public.provider_applications set status = 'submitted', submitted_at = now() where id = v_id;
  insert into public.provider_verification_events (user_id, application_id, event, actor_id)
  values (v_user, v_id, 'change_submitted', v_user);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider_application.business_change', 'provider_application', v_id,
          null, jsonb_build_object('status', 'submitted'));
  return v_id;
end;
$$;

-- 8. 관리자 함수 ---------------------------------------------------------------
-- 8-1. 사업자 정보 보기 (번호는 가려서)
create function public.admin_provider_application_business(p_id uuid)
returns table (
  business_type text, masked_number text, legal_name text, representative_name text, business_address text,
  business_region text, business_item text, has_document boolean, check_result jsonb, checked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select b.business_type, private.mask_business_number(b.business_number), b.legal_name, b.representative_name,
           b.business_address, b.business_region, b.business_item, (b.document_path is not null), b.check_result, b.checked_at
      from public.provider_application_business b where b.application_id = p_id;
end;
$$;

-- 8-2. 번호 원문 열람 (사유 필수 + 감사 기록)
create function public.admin_reveal_business_number(p_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_num text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception '열람 사유를 5자 이상 입력하세요' using errcode = '22023';
  end if;
  select business_number into v_num from public.provider_application_business where application_id = p_id;
  if not found then
    raise exception '사업자 정보를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason)
  values (auth.uid(), 'admin', 'pii.reveal', 'provider_application', p_id, jsonb_build_object('field', 'business_number'), v_reason);
  return v_num;
end;
$$;

-- 8-3. 증빙 파일 열람: 저장 위치를 돌려주고 열람 기록을 남긴다 (파일은 서버가 대신 전달)
create function public.admin_view_business_document(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select document_path into v_path from public.provider_application_business where application_id = p_id;
  if v_path is null then
    raise exception '증빙 파일이 없습니다' using errcode = 'P0002';
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason)
  values (auth.uid(), 'admin', 'pii.view_document', 'provider_application', p_id,
          jsonb_build_object('field', 'business_document'), '사업자등록증 열람');
  return v_path;
end;
$$;

-- 8-4. 확인 항목 기록 (모두 확인해야 승인 가능)
create function public.admin_record_business_check(
  p_id uuid, p_number_matches boolean, p_name_matches boolean, p_document_ok boolean, p_status_ok boolean, p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.provider_applications;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select * into a from public.provider_applications where id = p_id for update;
  if not found then raise exception '지원서를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if a.status not in ('submitted', 'reviewing') then
    raise exception '심사 중인 지원서만 확인 항목을 기록할 수 있습니다' using errcode = '22023';
  end if;
  perform private.assert_business_ready(a.id, a.applicant_id);
  update public.provider_application_business set
    check_result = jsonb_build_object(
      'number_matches', coalesce(p_number_matches, false), 'name_matches', coalesce(p_name_matches, false),
      'document_ok', coalesce(p_document_ok, false), 'business_status_ok', coalesce(p_status_ok, false), 'note', v_note),
    checked_by = auth.uid(), checked_at = now()
  where application_id = a.id;
  insert into public.provider_verification_events (user_id, application_id, event, note, actor_id)
  values (a.applicant_id, a.id, 'business_checked', v_note, auth.uid());
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason)
  values (auth.uid(), 'admin', 'provider_application.business_check', 'provider_application', a.id,
          jsonb_build_object('number_matches', coalesce(p_number_matches, false), 'name_matches', coalesce(p_name_matches, false),
                             'document_ok', coalesce(p_document_ok, false), 'business_status_ok', coalesce(p_status_ok, false)),
          v_note);
end;
$$;

-- 8-5. 심사 (기존 함수를 같은 이름으로 교체: 승인 때 사업자 확인 필수, 이력 기록, 변경 신청 처리)
create or replace function public.admin_review_provider_application(p_id uuid, p_action text, p_note text)
returns public.application_status
language plpgsql
security definer
set search_path = ''
as $$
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
      perform private.notify(a.applicant_id, 'provider.approved', '전문가 입점이 승인되었어요',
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
$$;

-- 8-6. 이력 · 확인된 사업자 정보 보기
create function public.admin_provider_verification_events(p_user_id uuid)
returns table (id bigint, application_id uuid, event text, note text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select e.id, e.application_id, e.event, e.note, e.created_at
      from public.provider_verification_events e where e.user_id = p_user_id order by e.created_at, e.id;
end;
$$;

create function public.admin_provider_business(p_user_id uuid)
returns table (
  business_type text, masked_number text, legal_name text, business_region text, verified_at timestamptz, can_sell boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select b.business_type, private.mask_business_number(b.business_number), b.legal_name, b.business_region,
           b.verified_at, private.can_sell(b.user_id)
      from public.provider_business b where b.user_id = p_user_id;
end;
$$;

-- 9. 탈퇴 정리 (사업자 정보·증빙 위치 삭제. 저장소 파일 삭제는 서버 정리 작업이 필요함: 문서 참고) --------------
create or replace function private.on_member_withdrawn_provider()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.provider_applications set
      display_name = '', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      portfolio_url = null, video_url = null, instagram_handle = null, service_intro = '',
      status = case when status in ('draft', 'submitted', 'reviewing', 'revision_requested') then 'rejected'::public.application_status else status end,
      review_note = case when status in ('draft', 'submitted', 'reviewing', 'revision_requested') then '회원 탈퇴' else review_note end
    where applicant_id = new.id;
    delete from public.provider_application_business
     where application_id in (select id from public.provider_applications where applicant_id = new.id);
    delete from public.provider_business where user_id = new.id;
    delete from public.provider_portfolio_items where provider_id = new.id;
    update public.provider_profiles set
      display_name = '탈퇴한 전문가', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      instagram_handle = null, status = 'suspended'
    where user_id = new.id;
  end if;
  return new;
end;
$$;

-- 10. 실행 권한 -----------------------------------------------------------------
revoke all on function public.my_can_sell() from public, anon;
grant execute on function public.my_can_sell() to authenticated;
revoke all on function public.save_provider_business(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.save_provider_business(text, text, text, text, text, text, text, text) to authenticated;
revoke all on function public.my_provider_application_business() from public, anon;
grant execute on function public.my_provider_application_business() to authenticated;
revoke all on function public.my_provider_business() from public, anon;
grant execute on function public.my_provider_business() to authenticated;
revoke all on function public.submit_provider_business_change(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_provider_business_change(text, text, text, text, text, text, text, text) to authenticated;
revoke all on function public.admin_provider_application_business(uuid) from public, anon;
grant execute on function public.admin_provider_application_business(uuid) to authenticated;
revoke all on function public.admin_reveal_business_number(uuid, text) from public, anon;
grant execute on function public.admin_reveal_business_number(uuid, text) to authenticated;
revoke all on function public.admin_view_business_document(uuid) from public, anon;
grant execute on function public.admin_view_business_document(uuid) to authenticated;
revoke all on function public.admin_record_business_check(uuid, boolean, boolean, boolean, boolean, text) from public, anon;
grant execute on function public.admin_record_business_check(uuid, boolean, boolean, boolean, boolean, text) to authenticated;
revoke all on function public.admin_provider_verification_events(uuid) from public, anon;
grant execute on function public.admin_provider_verification_events(uuid) to authenticated;
revoke all on function public.admin_provider_business(uuid) from public, anon;
grant execute on function public.admin_provider_business(uuid) to authenticated;
