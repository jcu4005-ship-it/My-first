-- ============================================================================
-- 가입 개방 · 메이트 지원서 간소화 · 프로그램 심사 '보류(수정 요청)'
--  구조: 누구나 가입(자동으로 참가자) → 로그인한 회원이 메이트 지원 → 운영자 승인(메이트 권한) →
--        메이트가 프로그램 제출 → 운영자 프로그램 승인 → 공개·모집
--  - 메이트 심사(host_applications)와 프로그램 심사(meetups)는 서로 다른 단계로 그대로 분리
--  - 기존 회원·지원서·프로그램 데이터는 건드리지 않음 (함수 교체와 열 1개 추가만)
-- ============================================================================

-- 1. 메이트 지원서: '만들고 싶은 모임'은 선택으로 (프로그램 내용은 메이트 승인 뒤 프로그램 심사에서 봄)
create or replace function public.submit_host_application()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  a public.host_applications;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select * into a from public.host_applications
   where applicant_id = v_user and status in ('draft', 'revision_requested') for update;
  if not found then
    raise exception '제출할 지원서가 없습니다' using errcode = 'P0002';
  end if;
  if char_length(a.display_name) < 2 then raise exception '활동 이름을 2자 이상 입력하세요' using errcode = '22023'; end if;
  if a.contact_phone = '' then raise exception '연락받을 휴대폰 번호를 입력하세요' using errcode = '22023'; end if;
  if char_length(a.passion) < 10 then raise exception '시간 가는 줄 모르고 하는 일을 10자 이상 적어 주세요' using errcode = '22023'; end if;
  if char_length(a.often_asked) < 10 then raise exception '주변에서 자주 묻거나 부탁하는 것을 10자 이상 적어 주세요' using errcode = '22023'; end if;
  if a.consented_at is null then raise exception '개인정보·제출 자료 이용에 동의해 주세요' using errcode = '22023'; end if;

  update public.host_applications set status = 'submitted', submitted_at = now() where id = a.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'host_application.submit', 'host_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', 'submitted'));
end;
$$;

-- 2. 프로그램 심사: 승인(공개) · 보류(수정 요청) · 반려 — 상태 값은 늘리지 않고 표식 1개만 추가
--    보류 = 상태 'rejected' + review_hold=true (메이트가 고쳐서 다시 제출할 수 있음, 기존 흐름 그대로)
alter table public.meetups add column review_hold boolean not null default false;
grant select (review_hold) on public.meetups to authenticated;

create or replace function public.admin_review_meetup(p_meetup_id uuid, p_action text, p_note text)
returns public.meetup_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  v_next public.meetup_status;
  v_hold boolean := false;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select * into m from public.meetups where id = p_meetup_id for update;
  if not found then
    raise exception '모임을 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if p_action in ('reject', 'hold', 'suspend') and (p_note is null or char_length(btrim(p_note)) < 5) then
    raise exception '사유를 5자 이상 입력하세요' using errcode = '22023';
  end if;

  if p_action = 'publish' and m.status = 'pending_review' then
    if not exists (select 1 from public.host_profiles where user_id = m.host_id and status = 'approved') then
      raise exception '승인된 호스트의 모임만 공개할 수 있습니다' using errcode = '22023';
    end if;
    v_next := 'published';
  elsif p_action = 'reject' and m.status = 'pending_review' then
    v_next := 'rejected';
  elsif p_action = 'hold' and m.status = 'pending_review' then
    v_next := 'rejected';
    v_hold := true;
  elsif p_action = 'suspend' and m.status = 'published' then
    v_next := 'suspended';
  elsif p_action = 'unsuspend' and m.status = 'suspended' then
    v_next := 'published';
  else
    raise exception '지금 상태(%)에서는 할 수 없는 작업입니다', m.status using errcode = '22023';
  end if;

  update public.meetups
     set status = v_next,
         review_hold = v_hold,
         review_note = case when v_next = 'published' then null else btrim(p_note) end,
         published_at = case when v_next = 'published' then coalesce(published_at, now()) else published_at end
   where id = m.id;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'meetup.' || p_action, 'meetup', m.id,
          jsonb_build_object('status', m.status), jsonb_build_object('status', v_next), nullif(btrim(coalesce(p_note, '')), ''));
  return v_next;
end;
$$;

-- 보류(수정 요청)는 반려와 다른 알림 문구로
create or replace function private.notify_meetup_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and new.status in ('published', 'rejected', 'suspended') and not new.is_sample then
    perform private.notify(new.host_id, 'meetup.' || new.status::text,
      case when new.status = 'published' then '프로그램이 공개되었어요'
           when new.status = 'rejected' and new.review_hold then '프로그램 수정 요청이 있어요'
           when new.status = 'rejected' then '프로그램 심사가 반려되었어요'
           else '프로그램이 운영 정지되었어요' end,
      new.title || coalesce(' · ' || new.review_note, ''), '/host/meetups/' || new.id);
  end if;
  return new;
end;
$$;
