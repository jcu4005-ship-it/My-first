-- 간편 로그인(카카오 등) 가입
-- 간편 로그인은 가입 순간에 초대 코드·닉네임·동의 정보를 함께 보낼 수 없어서,
--  1) 계정(auth.users)은 먼저 만들어지고  2) 프로필·역할·동의는 가입 뒤 확인 화면에서 complete_social_signup 으로 만든다.
-- 프로필이 없는 계정은 아무 권한이 없다(회원 판단은 profiles·user_roles 기준). 이메일 가입은 그대로.

-- 1) 이메일 가입이 아니면(=간편 로그인) 가입 트리거에서 초대·동의 검사를 건너뜀
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  consents jsonb := coalesce(meta -> 'consents', '{}'::jsonb);
  v_nickname text := private.clean_nickname(meta ->> 'nickname');
  v_terms text := consents ->> 'terms_version';
  v_privacy text := consents ->> 'privacy_version';
  v_age boolean := coalesce((consents ->> 'age_14_plus')::boolean, false);
  v_marketing boolean := coalesce((consents ->> 'marketing')::boolean, false);
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') <> 'email' then
    return new; -- 간편 로그인: 프로필은 complete_social_signup 에서 만든다
  end if;
  if v_nickname = '' then
    raise exception 'nickname_required' using errcode = '23514';
  end if;
  if v_terms is null or v_privacy is null or not v_age then
    raise exception 'required_consents_missing' using errcode = '23514';
  end if;

  insert into public.profiles (id, nickname) values (new.id, v_nickname);
  insert into public.profile_private (user_id) values (new.id);
  insert into public.user_roles (user_id, role) values (new.id, 'participant');

  insert into public.legal_consents (user_id, consent_type, document_version, agreed) values
    (new.id, 'terms', v_terms, true),
    (new.id, 'privacy', v_privacy, true),
    (new.id, 'age_14_plus', v_terms, true),
    (new.id, 'marketing', coalesce(consents ->> 'marketing_version', v_terms), v_marketing);

  return new;
end;
$$;

create or replace function private.check_invite_on_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') <> 'email' then
    return new; -- 간편 로그인: 초대 코드는 complete_social_signup 에서 확인·사용 처리
  end if;
  if not private.setting_invite_only() then
    return new;
  end if;
  update public.invite_codes
     set used_count = used_count + 1
   where code = v_code and is_active and used_count < max_uses
     and (expires_at is null or expires_at > now());
  if not found then
    raise exception 'invite_required' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- 2) 가입 완료: 로그인한 본인이, 프로필이 아직 없을 때 한 번만
create function public.complete_social_signup(
  p_nickname text,
  p_terms_version text,
  p_privacy_version text,
  p_marketing_version text,
  p_age_14_plus boolean,
  p_marketing boolean,
  p_invite_code text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  -- 이메일 가입 계정은 가입 때 이미 처리되므로 간편 로그인 계정만
  if coalesce((select raw_app_meta_data ->> 'provider' from auth.users where id = v_uid), 'email') = 'email' then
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

  -- 이 코드가 메이트 지원서용이면 그 지원서에 연결
  if v_code <> '' then
    update public.creator_applications a
       set applicant_id = v_uid
      from public.invite_codes c
     where c.code = v_code and c.creator_application_id = a.id and a.applicant_id is null;
  end if;
end;
$$;

revoke all on function public.complete_social_signup(text, text, text, text, boolean, boolean, text) from public, anon;
grant execute on function public.complete_social_signup(text, text, text, text, boolean, boolean, text) to authenticated;
