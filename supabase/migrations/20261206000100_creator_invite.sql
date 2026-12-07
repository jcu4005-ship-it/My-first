-- ============================================================================
-- 메이트 지원서에서 바로 호스트로 초대
--  - 관리자가 메이트 지원 상세에서 "호스트로 초대"를 누르면 1회용 초대 코드가 자동으로 만들어진다 (30일 유효)
--  - 그 코드로 가입하면 지원서(creator_applications.applicant_id)가 가입한 회원과 연결된다
--  - 가입한 회원은 정식 호스트 지원서를 쓸 때 자기 메이트 지원서 내용을 미리 채워 받는다 (본인 것만)
--  - 모두 DB 함수로만: 관리자(2단계 인증)만 초대 가능, 감사 기록 남김
-- ============================================================================

alter table public.invite_codes
  add column creator_application_id uuid references public.creator_applications (id) on delete set null;

-- 한 지원서에 쓸 수 있는 코드는 동시에 하나
create unique index invite_codes_one_active_per_application
  on public.invite_codes (creator_application_id)
  where creator_application_id is not null and is_active;

-- 관리자: 이 지원자를 호스트로 초대 (이미 쓸 수 있는 코드가 있으면 그대로 돌려줌)
create function public.admin_invite_creator_application(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
  v_old record;
  v_code text;
  v_inv_id uuid;
  v_expires timestamptz := now() + interval '30 days';
  v_try integer := 0;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select id, name, status, applicant_id into a from public.creator_applications where id = p_id for update;
  if not found then
    raise exception '지원서를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if a.status = 'rejected' then
    raise exception '거절한 지원서는 초대할 수 없습니다. 상태를 바꾼 뒤 다시 시도하세요' using errcode = '22023';
  end if;
  if a.applicant_id is not null then
    raise exception '이미 가입한 지원자입니다' using errcode = '22023';
  end if;

  select code, expires_at into v_old from public.invite_codes
   where creator_application_id = p_id and is_active and used_count < max_uses
     and (expires_at is null or expires_at > now())
   limit 1;
  if found then
    return jsonb_build_object('code', v_old.code, 'expires_at', v_old.expires_at, 'existing', true);
  end if;

  -- 만료되었거나 쓰고 남은 이전 코드는 끄고 새로 발급
  update public.invite_codes set is_active = false where creator_application_id = p_id and is_active;
  loop
    v_try := v_try + 1;
    v_code := 'MATE-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from public.invite_codes where code = v_code);
    if v_try > 5 then
      raise exception '초대 코드를 만들지 못했습니다. 다시 시도하세요' using errcode = '55000';
    end if;
  end loop;

  insert into public.invite_codes (code, note, max_uses, expires_at, created_by, creator_application_id)
  values (v_code, left('메이트 초대: ' || a.name, 100), 1, v_expires, auth.uid(), p_id)
  returning id into v_inv_id;

  if a.status <> 'collaborating' then
    update public.creator_applications
       set status = 'collaborating', status_changed_at = now(), reviewed_by = auth.uid()
     where id = p_id;
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (auth.uid(), 'admin', 'creator_application.invite', 'creator_application', p_id,
          jsonb_build_object('status', a.status),
          jsonb_build_object('status', 'collaborating', 'invite_code_id', v_inv_id, 'expires_at', v_expires));

  return jsonb_build_object('code', v_code, 'expires_at', v_expires, 'existing', false);
end;
$$;
revoke all on function public.admin_invite_creator_application(uuid) from public, anon;
grant execute on function public.admin_invite_creator_application(uuid) to authenticated;

-- 가입 직후: 이 코드가 어떤 메이트 지원서용이면 그 지원서에 가입한 회원을 연결
-- (이름이 on_auth_user_created 보다 뒤라서 프로필이 먼저 만들어진 다음에 실행됨)
create function private.link_creator_application_on_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
begin
  if v_code = '' then
    return new;
  end if;
  update public.creator_applications a
     set applicant_id = new.id
    from public.invite_codes c
   where c.code = v_code and c.creator_application_id = a.id and a.applicant_id is null;
  return new;
end;
$$;
revoke all on function private.link_creator_application_on_signup() from public, anon, authenticated;

create trigger zz_link_creator_application
  after insert on auth.users
  for each row execute function private.link_creator_application_on_signup();

-- 본인: 내 메이트 지원서 내용 (호스트 지원서 미리 채우기용). 연결된 본인 것만 보임
create function public.my_creator_application_prefill()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', a.name, 'strength', a.strength, 'experience', a.experience, 'motivation', a.motivation,
    'link_url', a.link_url, 'wished_activity', a.wished_activity, 'contact_phone', a.contact_phone)
    from public.creator_applications a
   where a.applicant_id = auth.uid()
   order by a.applied_at desc
   limit 1
$$;
revoke all on function public.my_creator_application_prefill() from public, anon;
grant execute on function public.my_creator_application_prefill() to authenticated;
