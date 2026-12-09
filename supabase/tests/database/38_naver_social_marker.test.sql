-- 네이버 간편 로그인: 서버가 붙이는 표식(raw_app_meta_data.social_provider)으로 간편 로그인 계정 인식
begin;
\ir _helpers.psql
select plan(8);

update public.app_settings set invite_only = true where id;
insert into public.invite_codes (code, note, max_uses, created_by) values ('NAVER-1', '테스트', 1, null);

-- 표식이 있는 계정: 초대제여도 계정 생성 가능, 프로필은 아직 없음
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nv_user@test.local',
        '{"provider":"email","providers":["email"],"social_provider":"naver"}', '{}', now(), now());
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 0, '표식 계정은 가입 직후 프로필이 없다');

-- 표식이 없는 이메일 가입은 초대제에서 계속 막힌다
select throws_ok($$ insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nv_plain@test.local',
          '{"provider":"email","providers":["email"]}', '{"nickname":"일반가입","consents":{"terms_version":"v","privacy_version":"v","age_14_plus":true}}', now(), now()) $$,
  '23514', 'invite_required', '표식 없는 이메일 가입은 초대 코드가 필요');

-- 가입자가 자기 user_metadata 에 같은 이름을 넣어도 표식으로 인정되지 않는다
select throws_ok($$ insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nv_fake@test.local',
          '{"provider":"email","providers":["email"]}', '{"social_provider":"naver","nickname":"위조","consents":{"terms_version":"v","privacy_version":"v","age_14_plus":true}}', now(), now()) $$,
  '23514', 'invite_required', 'user_metadata 의 표식은 무시');

-- 표식 계정도 가입 확인 화면(complete_social_signup)에서 초대 코드·동의를 거쳐야 회원이 된다
select pg_temp.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.complete_social_signup('네이버님', 'v', 'v', 'v', true, false, 'WRONG') $$, '23514', 'invite_required', '초대 코드가 틀리면 불가');
select lives_ok($$ select public.complete_social_signup('네이버님', 'v1', 'v2', 'v3', true, false, 'naver-1') $$, '올바르면 가입 완료');
select pg_temp.logout();
select is((select role::text from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000a1'), 'participant', '참가자 역할만');

-- 표식 없는 이메일 계정은 이 경로를 쓸 수 없다
select pg_temp.create_member('nv_email@test.local', 'nvEmail') as e \gset
select pg_temp.login_as(:'e');
select throws_ok($$ select public.complete_social_signup('다른닉네임', 'v', 'v', 'v', true, false, 'NAVER-1') $$, '42501', 'not_social_account', '이메일 가입 계정은 불가');
select pg_temp.logout();

select * from finish();
rollback;
