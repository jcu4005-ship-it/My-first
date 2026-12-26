-- ============================================================================
-- 웨딩 마켓플레이스 전환 1~2단계: 전문가(provider) 기반 구조 + 입점 신청·승인
--  - 기존 모임·예약·결제 테이블은 건드리지 않음 (추가만)
--  - 카테고리 4종(사회자·축가·사진/영상·플래너), 전문가 공개 프로필, 포트폴리오, 입점 지원서
--  - 쓰기는 모두 DB 함수로만 (직접 INSERT/UPDATE/DELETE 권한 없음), 상태 변경은 감사 기록
--  - 전문가 검증 수준을 구분: listed(단순 입점) / documents(서류 확인) / portfolio(경력·포트폴리오 검증)
--  - 휴대폰 번호는 이번 단계에서 받지 않음 (연락은 알림·1:1 문의). PII 보호 패턴 적용 후 추가
-- ============================================================================

-- 1. 카테고리 -----------------------------------------------------------------
create table public.provider_categories (
  slug text primary key check (slug ~ '^[a-z_]{2,30}$'),
  name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true
);
insert into public.provider_categories (slug, name, description, sort_order) values
  ('emcee',      '웨딩 사회자',  '진행 스타일과 실제 영상으로 고르는 사회자', 10),
  ('singer',     '축가·공연',    '레퍼토리와 공연 영상으로 고르는 축가 가수', 20),
  ('photo_video','사진·영상',    '촬영 스타일과 실제 작업물로 고르는 작가',   30),
  ('planner',    '웨딩플래너',   '경력과 진행 사례로 고르는 플래너',          40);

alter table public.provider_categories enable row level security;
revoke all on public.provider_categories from public, anon, authenticated;
grant select on public.provider_categories to anon, authenticated;
create policy provider_categories_select on public.provider_categories
  for select to anon, authenticated using (is_active);

-- 2. 전문가 공개 프로필 ---------------------------------------------------------
create table public.provider_profiles (
  user_id uuid primary key references public.profiles (id) on delete restrict,
  category_slug text not null references public.provider_categories (slug),
  slug text not null unique default ('p-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  display_name text not null check (char_length(display_name) between 2 and 30),
  headline text not null default '' check (char_length(headline) <= 60),
  bio text not null default '' check (char_length(bio) <= 2000),
  regions text[] not null default '{}' check (cardinality(regions) <= 10),
  career text not null default '' check (char_length(career) <= 1500),
  style_tags text[] not null default '{}' check (cardinality(style_tags) <= 10),
  instagram_handle text check (instagram_handle is null or instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  verification_level text not null default 'listed' check (verification_level in ('listed', 'documents', 'portfolio')),
  status text not null default 'approved' check (status in ('approved', 'suspended')),
  last_active_at timestamptz not null default now(),
  is_sample boolean not null default false,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index provider_profiles_category_idx on public.provider_profiles (category_slug, status);
create trigger provider_profiles_set_updated_at before update on public.provider_profiles
  for each row execute function private.set_updated_at();

alter table public.provider_profiles enable row level security;
revoke all on public.provider_profiles from public, anon, authenticated;
grant select (user_id, category_slug, slug, display_name, headline, bio, regions, career, style_tags,
              instagram_handle, verification_level, status, last_active_at, is_sample, created_at)
  on public.provider_profiles to anon, authenticated;
create policy provider_profiles_select on public.provider_profiles
  for select to anon, authenticated
  using (status = 'approved' or user_id = (select auth.uid()) or (select private.is_admin()));

-- 3. 포트폴리오 ----------------------------------------------------------------
create table public.provider_portfolio_items (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('photo', 'video', 'audio', 'case')),
  url text not null check (url ~ '^https://' and char_length(url) <= 500),
  title text not null default '' check (char_length(title) <= 80),
  caption text not null default '' check (char_length(caption) <= 300),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index provider_portfolio_provider_idx on public.provider_portfolio_items (provider_id, sort_order);

alter table public.provider_portfolio_items enable row level security;
revoke all on public.provider_portfolio_items from public, anon, authenticated;
grant select (id, provider_id, kind, url, title, caption, sort_order, created_at)
  on public.provider_portfolio_items to anon, authenticated;
create policy provider_portfolio_select on public.provider_portfolio_items
  for select to anon, authenticated
  using (
    provider_id = (select auth.uid())
    or (select private.is_admin())
    or exists (select 1 from public.provider_profiles p where p.user_id = provider_id and p.status = 'approved')
  );

-- 4. 입점 지원서 ---------------------------------------------------------------
create table public.provider_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles (id) on delete restrict,
  status public.application_status not null default 'draft',
  category_slug text references public.provider_categories (slug),
  display_name text not null default '' check (char_length(display_name) <= 30),
  headline text not null default '' check (char_length(headline) <= 60),
  bio text not null default '' check (char_length(bio) <= 2000),
  career text not null default '' check (char_length(career) <= 1500),
  regions text[] not null default '{}' check (cardinality(regions) <= 10),
  style_tags text[] not null default '{}' check (cardinality(style_tags) <= 10),
  portfolio_url text check (portfolio_url is null or (portfolio_url ~ '^https://' and char_length(portfolio_url) <= 300)),
  video_url text check (video_url is null or (video_url ~ '^https://' and char_length(video_url) <= 300)),
  instagram_handle text check (instagram_handle is null or instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  service_intro text not null default '' check (char_length(service_intro) <= 2000),
  consented_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index provider_applications_one_open on public.provider_applications (applicant_id)
  where status in ('draft', 'submitted', 'reviewing', 'revision_requested');
create index provider_applications_status_idx on public.provider_applications (status, submitted_at desc);
create trigger provider_applications_set_updated_at before update on public.provider_applications
  for each row execute function private.set_updated_at();

alter table public.provider_applications enable row level security;
revoke all on public.provider_applications from public, anon, authenticated;
grant select on public.provider_applications to authenticated;
create policy provider_applications_select on public.provider_applications
  for select to authenticated
  using (applicant_id = (select auth.uid()) or (select private.is_admin()));

-- 5. 지원자 함수 ---------------------------------------------------------------
create function public.save_provider_application(
  p_category text, p_display_name text, p_headline text, p_bio text, p_career text,
  p_regions text[], p_style_tags text[], p_portfolio_url text, p_video_url text,
  p_instagram text, p_service_intro text, p_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  a record;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if exists (select 1 from public.provider_profiles where user_id = v_user) then
    raise exception '이미 입점한 전문가입니다' using errcode = '22023';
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
$$;

create function public.submit_provider_application()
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
   where applicant_id = v_user and status in ('draft', 'revision_requested') for update;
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

  update public.provider_applications set status = 'submitted', submitted_at = now() where id = a.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider_application.submit', 'provider_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', 'submitted'));
end;
$$;

-- 6. 관리자 심사 ---------------------------------------------------------------
create function public.admin_review_provider_application(p_id uuid, p_action text, p_note text)
returns public.application_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.provider_applications;
  v_next public.application_status;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select * into a from public.provider_applications where id = p_id for update;
  if not found then
    raise exception '지원서를 찾을 수 없습니다' using errcode = 'P0002';
  end if;

  if p_action = 'start_review' and a.status = 'submitted' then
    v_next := 'reviewing';
  elsif p_action = 'request_revision' and a.status in ('submitted', 'reviewing') then
    if v_note is null or char_length(v_note) < 5 then
      raise exception '수정 요청 내용을 5자 이상 입력하세요' using errcode = '22023';
    end if;
    v_next := 'revision_requested';
  elsif p_action = 'reject' and a.status in ('submitted', 'reviewing') then
    if v_note is null or char_length(v_note) < 5 then
      raise exception '반려 사유를 5자 이상 입력하세요' using errcode = '22023';
    end if;
    v_next := 'rejected';
  elsif p_action = 'approve' and a.status in ('submitted', 'reviewing') then
    v_next := 'approved';
  else
    raise exception '지금 상태(%)에서는 할 수 없는 작업입니다', a.status using errcode = '22023';
  end if;

  update public.provider_applications
     set status = v_next, review_note = coalesce(v_note, review_note), reviewed_by = auth.uid(), reviewed_at = now()
   where id = a.id;

  if v_next = 'approved' then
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
    perform private.notify(a.applicant_id, 'provider.approved', '전문가 입점이 승인되었어요',
                           '프로필과 포트폴리오를 다듬어 주세요.', '/provider');
  elsif v_next = 'revision_requested' then
    perform private.notify(a.applicant_id, 'provider.revision_requested', '입점 지원서 수정 요청이 있어요', v_note, '/provider/apply');
  elsif v_next = 'rejected' then
    perform private.notify(a.applicant_id, 'provider.rejected', '입점 지원이 반려되었어요', v_note, '/provider/apply');
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'provider_application.' || p_action, 'provider_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', v_next), v_note);
  return v_next;
end;
$$;

-- 활동 중지 / 재개
create function public.admin_set_provider_active(p_user_id uuid, p_active boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  h record;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception '사유를 5자 이상 입력하세요' using errcode = '22023';
  end if;
  select pp.user_id, pp.status, pp.display_name, p.status as member_status
    into h
    from public.provider_profiles pp join public.profiles p on p.id = pp.user_id
   where pp.user_id = p_user_id
   for update of pp;
  if not found then
    raise exception '전문가를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if p_active then
    if h.status <> 'suspended' then
      raise exception '활동 중지된 전문가만 다시 활성화할 수 있습니다' using errcode = '22023';
    end if;
    if h.member_status <> 'active' or h.display_name = '탈퇴한 전문가' then
      raise exception '탈퇴했거나 이용이 제한된 회원은 다시 활성화할 수 없습니다' using errcode = '22023';
    end if;
    update public.provider_profiles set status = 'approved' where user_id = p_user_id;
  else
    if h.status <> 'approved' then
      raise exception '승인된 전문가만 활동을 중지할 수 있습니다' using errcode = '22023';
    end if;
    update public.provider_profiles set status = 'suspended' where user_id = p_user_id;
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', case when p_active then 'provider.reactivate' else 'provider.deactivate' end,
          'provider', p_user_id, jsonb_build_object('status', h.status),
          jsonb_build_object('status', case when p_active then 'approved' else 'suspended' end), v_reason);
  perform private.notify(p_user_id,
    case when p_active then 'provider.reactivated' else 'provider.deactivated' end,
    case when p_active then '전문가 활동이 다시 시작되었어요' else '전문가 활동이 일시 중지되었어요' end,
    v_reason, case when p_active then '/provider' else '/me' end);
end;
$$;

-- 검증 수준 변경 (사유 필수 · 감사 기록)
create function public.admin_set_provider_verification(p_user_id uuid, p_level text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if p_level not in ('listed', 'documents', 'portfolio') then
    raise exception '검증 수준을 확인해 주세요' using errcode = '22023';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception '확인한 내용(사유)을 5자 이상 입력하세요' using errcode = '22023';
  end if;
  select verification_level into v_before from public.provider_profiles where user_id = p_user_id for update;
  if not found then
    raise exception '전문가를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  update public.provider_profiles set verification_level = p_level where user_id = p_user_id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'provider.verification', 'provider', p_user_id,
          jsonb_build_object('level', v_before), jsonb_build_object('level', p_level), v_reason);
end;
$$;

-- 7. 전문가 본인: 프로필·포트폴리오 관리 -----------------------------------------
create function public.update_my_provider_profile(
  p_headline text, p_bio text, p_career text, p_regions text[], p_style_tags text[], p_instagram text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  update public.provider_profiles set
    headline = btrim(coalesce(p_headline, '')),
    bio = btrim(coalesce(p_bio, '')),
    career = btrim(coalesce(p_career, '')),
    regions = coalesce(p_regions, '{}'),
    style_tags = coalesce(p_style_tags, '{}'),
    instagram_handle = nullif(btrim(coalesce(p_instagram, '')), ''),
    last_active_at = now()
  where user_id = v_user and status = 'approved';
  if not found then
    raise exception '승인된 전문가만 프로필을 고칠 수 있습니다' using errcode = '42501';
  end if;
end;
$$;

create function public.add_provider_portfolio_item(p_kind text, p_url text, p_title text, p_caption text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count int;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if not exists (select 1 from public.provider_profiles where user_id = v_user and status = 'approved') then
    raise exception '승인된 전문가만 포트폴리오를 등록할 수 있습니다' using errcode = '42501';
  end if;
  select count(*) into v_count from public.provider_portfolio_items where provider_id = v_user;
  if v_count >= 40 then
    raise exception '포트폴리오는 최대 40개까지 등록할 수 있어요' using errcode = '22023';
  end if;
  insert into public.provider_portfolio_items (provider_id, kind, url, title, caption, sort_order)
  values (v_user, p_kind, btrim(coalesce(p_url, '')), btrim(coalesce(p_title, '')), btrim(coalesce(p_caption, '')), v_count + 1)
  returning id into v_id;
  update public.provider_profiles set last_active_at = now() where user_id = v_user;
  return v_id;
end;
$$;

create function public.delete_provider_portfolio_item(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  delete from public.provider_portfolio_items where id = p_id and provider_id = auth.uid();
  if not found then
    raise exception '삭제할 항목이 없습니다' using errcode = 'P0002';
  end if;
end;
$$;

-- 8. 탈퇴 정리 -----------------------------------------------------------------
create function private.on_member_withdrawn_provider()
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
    delete from public.provider_portfolio_items where provider_id = new.id;
    update public.provider_profiles set
      display_name = '탈퇴한 전문가', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      instagram_handle = null, status = 'suspended'
    where user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.on_member_withdrawn_provider() from public, anon, authenticated;
create trigger profiles_on_withdrawn_provider after update of status on public.profiles
  for each row execute function private.on_member_withdrawn_provider();

-- 9. 실행 권한 -----------------------------------------------------------------
revoke all on function public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean) from public, anon;
grant execute on function public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean) to authenticated;
revoke all on function public.submit_provider_application() from public, anon;
grant execute on function public.submit_provider_application() to authenticated;
revoke all on function public.admin_review_provider_application(uuid, text, text) from public, anon;
grant execute on function public.admin_review_provider_application(uuid, text, text) to authenticated;
revoke all on function public.admin_set_provider_active(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_provider_active(uuid, boolean, text) to authenticated;
revoke all on function public.admin_set_provider_verification(uuid, text, text) from public, anon;
grant execute on function public.admin_set_provider_verification(uuid, text, text) to authenticated;
revoke all on function public.update_my_provider_profile(text, text, text, text[], text[], text) from public, anon;
grant execute on function public.update_my_provider_profile(text, text, text, text[], text[], text) to authenticated;
revoke all on function public.add_provider_portfolio_item(text, text, text, text) from public, anon;
grant execute on function public.add_provider_portfolio_item(text, text, text, text) to authenticated;
revoke all on function public.delete_provider_portfolio_item(uuid) from public, anon;
grant execute on function public.delete_provider_portfolio_item(uuid) to authenticated;
