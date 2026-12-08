-- 간편 로그인 가입: 계정은 먼저, 프로필·역할·동의는 complete_social_signup 으로
begin;
\ir _helpers.psql
select plan(14);

select pg_temp.create_member('ss_existing@test.local', 'ssExisting') as e \gset

-- 초대제가 켜져 있어도 간편 로그인 계정 자체는 만들어지고, 프로필은 아직 없음
update public.app_settings set invite_only = true where id;
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ss_kakao@test.local',
        '{"provider":"kakao","providers":["kakao"]}', '{"name":"카카오이름"}', now(), now());
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'), 0, '간편 로그인 직후에는 프로필이 없음');
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000e1'), 0, '역할도 없음');

insert into public.invite_codes (code, note, max_uses, created_by)
values ('SOCIAL-1', '테스트', 1, null);

-- 로그인 안 하면 불가
select pg_temp.login_anon();
select throws_ok($$ select public.complete_social_signup('새닉네임', 'v', 'v', 'v', true, false, 'SOCIAL-1') $$, '42501', null, '로그인 전에는 불가');
select pg_temp.logout();

-- 이메일 가입 계정은 이 경로를 쓸 수 없음
select pg_temp.login_as(:'e');
select throws_ok($$ select public.complete_social_signup('다른닉네임', 'v', 'v', 'v', true, false, 'SOCIAL-1') $$, null, null, '이메일 가입 계정은 불가');
select pg_temp.logout();

select pg_temp.login_as('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$ select public.complete_social_signup('새닉네임', 'v', 'v', 'v', false, false, 'SOCIAL-1') $$, '23514', 'required_consents_missing', '만 14세 확인 없이는 불가');
select throws_ok($$ select public.complete_social_signup('새닉네임', 'v', 'v', 'v', true, false, 'WRONG') $$, '23514', 'invite_required', '초대 코드가 틀리면 불가');
select throws_ok($$ select public.complete_social_signup('ssexisting', 'v', 'v', 'v', true, false, 'SOCIAL-1') $$, '23505', 'nickname_unavailable', '이미 있는 닉네임(대소문자만 달라도)은 불가');
select throws_ok($$ select public.complete_social_signup('관리자', 'v', 'v', 'v', true, false, 'SOCIAL-1') $$, '23505', 'nickname_unavailable', '예약된 닉네임은 불가');
select lives_ok($$ select public.complete_social_signup('새닉네임', 'v1', 'v2', 'v3', true, true, 'social-1') $$, '올바르면 가입 완료');
select pg_temp.logout();

select is((select nickname from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'), '새닉네임', '프로필 생성');
select is((select role::text from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000e1'), 'participant', '역할은 참가자만');
select is((select count(*)::int from public.legal_consents where user_id = '00000000-0000-0000-0000-0000000000e1'), 4, '동의 기록 4건');
select is((select used_count from public.invite_codes where code = 'SOCIAL-1'), 1, '초대 코드 사용 처리');

select pg_temp.login_as('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$ select public.complete_social_signup('또다른닉', 'v', 'v', 'v', true, false, 'SOCIAL-1') $$, '23505', 'already_completed', '두 번째는 불가');
select pg_temp.logout();

select * from finish();
rollback;
