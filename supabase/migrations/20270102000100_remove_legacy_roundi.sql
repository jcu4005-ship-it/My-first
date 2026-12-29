-- 예전 라운디(오프라인 모임·메이트·신청·결제·정산·후기·저널) 시스템 삭제
-- 웨딩·행사 커머스로 사업을 바꾸며 쓰지 않게 된 표·함수·예약 작업을 지웁니다. (되돌릴 수 없음 — 운영 반영 전 백업 필수)
-- 남기는 것: 회원(profiles·profile_private·user_roles), 알림, 감사 기록, 서비스 설정, 약관 동의, 문의,
--           플랫폼 수수료 설정, 웨딩·전문가·상품·예약 관련 모든 표

-- 1. 예전 예약 작업(크론) 해제
do $$
declare j text;
begin
  foreach j in array array['roundi-session-reminders', 'roundi-review-requests', 'roundi-open-alerts', 'roundi-expire-holds'] loop
    if exists (select 1 from cron.job where jobname = j) then
      perform cron.unschedule(j);
    end if;
  end loop;
end $$;

-- 2. 남기는 표·함수에서 예전 표에 걸린 부분을 먼저 떼어 냄
drop trigger if exists zz_link_creator_application on auth.users;
drop trigger if exists profiles_on_withdrawn on public.profiles;
alter table public.support_tickets drop column if exists booking_id;
alter table public.invite_codes drop column if exists creator_application_id;

-- 문의 등록: 예전 '내 신청 연결'은 없앰 (인자는 옛 화면과 호환되도록 남겨 두되 무시)
create or replace function public.create_support_ticket(p_category public.support_category, p_subject text, p_body text, p_booking_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if p_category is null then
    raise exception '문의 분야를 골라 주세요' using errcode = '22023';
  end if;
  if char_length(v_subject) < 2 or char_length(v_subject) > 80 then
    raise exception '제목은 2~80자로 적어 주세요' using errcode = '22023';
  end if;
  if char_length(v_body) < 5 or char_length(v_body) > 2000 then
    raise exception '내용은 5~2000자로 적어 주세요' using errcode = '22023';
  end if;
  if p_booking_id is not null then
    null; -- 예전 '내 신청 연결' 인자: 더 이상 쓰지 않음(옛 화면과 호환용으로 인자만 유지)
  end if;
  -- 도배 방지: 하루 5건
  if (select count(*) from public.support_tickets where user_id = v_user and created_at > now() - interval '1 day') >= 5 then
    raise exception '문의는 하루 5건까지 남길 수 있어요. 기존 문의에 이어서 적어 주세요' using errcode = '22023';
  end if;
  insert into public.support_tickets (user_id, category, subject)
  values (v_user, p_category, v_subject) returning id into v_id;
  insert into public.support_messages (ticket_id, author_id, from_staff, body) values (v_id, v_user, false, v_body);
  return v_id;
end;
$function$;

-- 간편 로그인 가입 마무리: 메이트 지원서 초대 코드 연결 제거
create or replace function public.complete_social_signup(p_nickname text, p_terms_version text, p_privacy_version text, p_marketing_version text, p_age_14_plus boolean, p_marketing boolean, p_invite_code text default '')
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_nickname text := private.clean_nickname(p_nickname);
  v_key text := private.nickname_key(p_nickname);
  v_code text := upper(btrim(coalesce(p_invite_code, '')));
begin
  if v_uid is null then
    raise exception 'login_required' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'already_completed' using errcode = '23505';
  end if;
  if not private.is_social_account((select raw_app_meta_data from auth.users where id = v_uid)) then
    raise exception 'not_social_account' using errcode = '42501';
  end if;
  if v_nickname = '' then
    raise exception 'nickname_required' using errcode = '23514';
  end if;
  if p_terms_version is null or p_privacy_version is null or not coalesce(p_age_14_plus, false) then
    raise exception 'required_consents_missing' using errcode = '23514';
  end if;
  if private.is_reserved_nickname(v_key) or exists (select 1 from public.profiles where nickname_key = v_key) then
    raise exception 'nickname_unavailable' using errcode = '23505';
  end if;

  -- 초대제: 코드 확인과 사용 처리는 같은 트랜잭션 (가입 실패 시 사용 횟수도 되돌아감)
  if private.setting_invite_only() then
    update public.invite_codes
       set used_count = used_count + 1
     where code = v_code and is_active and used_count < max_uses
       and (expires_at is null or expires_at > now());
    if not found then
      raise exception 'invite_required' using errcode = '23514';
    end if;
  end if;

  insert into public.profiles (id, nickname) values (v_uid, v_nickname);
  insert into public.profile_private (user_id) values (v_uid);
  insert into public.user_roles (user_id, role) values (v_uid, 'participant');
  insert into public.legal_consents (user_id, consent_type, document_version, agreed) values
    (v_uid, 'terms', p_terms_version, true),
    (v_uid, 'privacy', p_privacy_version, true),
    (v_uid, 'age_14_plus', p_terms_version, true),
    (v_uid, 'marketing', coalesce(nullif(p_marketing_version, ''), p_terms_version), coalesce(p_marketing, false));
end;
$function$;

-- 회원 탈퇴: 예전 신청·모임·메이트 처리 제거 (전문가·예약 정리는 profiles_on_withdrawn_* 트리거가 계속 맡음)
create or replace function public.withdraw_my_account()
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (select 1 from public.profiles where id = v_user and status <> 'withdrawn') then
    raise exception '로그인이 필요합니다' using errcode = '42501', hint = 'login_required';
  end if;
  if exists (select 1 from public.user_roles where user_id = v_user and role = 'admin')
     and (select count(*) from public.user_roles where role = 'admin') = 1 then
    raise exception '마지막 관리자는 탈퇴할 수 없습니다' using errcode = 'P0001', hint = 'last_admin';
  end if;

  -- 개인정보 삭제·익명화
  update public.profiles
     set nickname = '탈퇴회원 ' || substr(replace(v_user::text, '-', ''), 1, 10), bio = null, avatar_url = null, status = 'withdrawn'
   where id = v_user;
  update public.profile_private
     set phone = null, birth_year = null, interests = '{}', adult_verified_at = null
   where user_id = v_user;
  delete from public.user_roles where user_id = v_user and role in ('host', 'admin');
  delete from public.notifications where user_id = v_user;

  -- 로그인 정보 삭제·차단 (이메일 익명화로 같은 이메일 재가입 가능)
  update auth.users
     set email = 'withdrawn+' || replace(v_user::text, '-', '') || '@deleted.invalid',
         phone = null, raw_user_meta_data = '{}'::jsonb, encrypted_password = '',
         banned_until = 'infinity'::timestamptz
   where id = v_user;
  delete from auth.identities where user_id = v_user;
  delete from auth.mfa_factors where user_id = v_user;
  delete from auth.sessions where user_id = v_user;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, reason)
  values (v_user, 'system', 'member.withdraw', 'member', v_user, '본인 탈퇴');
end;
$function$;

-- 3. 예전 사진 보관함 접근 규칙 해제 (보관함 자체는 Supabase 정책상 SQL로 지울 수 없어 비워 둠)
do $$
declare r record;
begin
  for r in select policyname from pg_policies
            where schemaname = 'storage' and tablename = 'objects'
              and policyname ~ '^(host_avatars|content_covers|meetup_covers)_' loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;

-- 4. 예전 표 삭제 (다른 표가 이 표들을 참조하는 연결은 위에서 이미 끊음)
drop table if exists
  public.payment_events, public.payments, public.settlements, public.coupons,
  public.session_notices, public.session_open_alerts, public.waitlist_entries, public.saved_meetups,
  public.reviews, public.bookings, public.meetup_sessions, public.meetups,
  public.contents, public.host_blocks, public.host_follows, public.host_profiles, public.host_applications,
  public.creator_application_notes, public.creator_application_outputs, public.creator_applications,
  public.categories
  cascade;

-- 5. 예전 함수 삭제 (오버로드 포함, 연결된 것이 남아 있으면 오류로 멈춰 알려 줌)
do $$
declare r record;
begin
  for r in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'private' and p.proname = any (array[
              'clear_waitlist_on_booking','coupon_discount','deny_blocked_booking','ensure_host_slug','expire_all_holds','expire_holds',
              'guard_meetup_category','guard_meetup_update','host_commission_bp','is_approved_host','link_creator_application_on_signup',
              'notify_followers_on_publish','notify_meetup_review','notify_waitlist_on_free_seat','on_member_withdrawn','owns_editable_meetup',
              'send_open_alerts','send_review_requests','send_session_reminders','settlement_eligible_at','stale_application_ids',
              'sync_settlement_from_payment']))
        or (n.nspname = 'public' and p.proname = any (array[
              'admin_add_creator_application_note','admin_advance_settlement','admin_application_contact','admin_create_coupon',
              'admin_count_stale_pii','admin_creator_application_contact','admin_invite_creator_application','admin_overview','admin_purge_stale_pii',
              'admin_recent_bookings','admin_review_content','admin_review_host','admin_review_host_application','admin_review_meetup',
              'admin_reviews','admin_set_coupon_active','admin_set_creator_application_status','admin_set_host_active','admin_set_host_slug',
              'admin_set_review_hidden','admin_settlements','admin_update_host_listing','apply_host','book_session','cancel_booking',
              'confirm_payment','delete_my_content','follow_host','host_block_booker','host_blocked_list','host_cancel_session',
              'host_follower_count','host_mark_attendance','host_meetup_participants','host_meetup_save_counts','host_meetup_sessions',
              'host_my_commission','host_my_reviews','host_my_settlements','host_my_stats','host_reply_review','host_send_session_notice',
              'host_session_notices','host_session_paid_bookings','host_set_coupon_consent','host_set_meetup_status','host_set_session_opens_at',
              'host_set_session_status','host_unblock','host_waitlist_counts','join_waitlist','leave_waitlist','my_application_contact',
              'my_booking_payment','my_bookings','my_creator_application_prefill','my_open_alerts','my_reviewable_bookings','my_saved_meetups',
              'my_waitlist','preview_coupon','public_reviews','refund_amount_for','refund_booking','review_summary','save_content',
              'save_host_application','set_meetup_saved','set_open_alert','submit_content','submit_creator_application',
              'submit_host_application','unfollow_host','write_review']))
  loop
    execute format('drop function %I.%I(%s)', r.nspname, r.proname, r.args);
  end loop;
end $$;

-- 6. 쓰지 않는 종류(enum) 삭제 — 어디서든 아직 쓰이면 오류로 멈춰 알려 줌
drop type if exists public.booking_status, public.class_level, public.content_status, public.content_type,
  public.creator_application_status, public.creator_field, public.host_status, public.meetup_status,
  public.meetup_type, public.payment_status, public.pillar, public.session_status, public.settlement_status;

insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, reason)
values (null, 'system', 'system.legacy_removed', 'system', null, '예전 라운디 모임·메이트·결제·정산 시스템 삭제');
