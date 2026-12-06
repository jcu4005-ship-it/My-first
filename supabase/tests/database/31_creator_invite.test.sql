-- 메이트 지원서에서 호스트로 초대: 관리자만 초대, 1회용 코드, 가입 시 지원서 연결, 본인 것만 미리 채움
begin;
\ir _helpers.psql
select plan(14);

select pg_temp.create_member('ci_admin@test.local', 'ciAdmin') as a \gset
select pg_temp.create_member('ci_user@test.local', 'ciUser') as u \gset
select pg_temp.grant_role_direct(:'a', 'admin');

insert into public.creator_applications (id, name, field, strength, experience, motivation, contact_phone, consented_at)
values ('00000000-0000-0000-0000-0000000000c1', '초대 테스트', 'art_culture', '사진을 잘 찍어요', '사진 5년', '함께하고 싶어요', '01012345678', now());
insert into public.creator_applications (id, name, field, strength, experience, motivation, contact_phone, consented_at, status)
values ('00000000-0000-0000-0000-0000000000c2', '거절 테스트', 'other', '잘하는 것입니다', '경험이 있어요', '함께하고 싶어요', '01022223333', now(), 'rejected');

-- 권한
select pg_temp.login_as(:'u');
select throws_ok($$ select public.admin_invite_creator_application('00000000-0000-0000-0000-0000000000c1') $$, '42501', null, '일반 회원은 초대 불가');
select pg_temp.logout();
select pg_temp.login_as(:'a', 'aal1');
select throws_ok($$ select public.admin_invite_creator_application('00000000-0000-0000-0000-0000000000c1') $$, '42501', null, '2단계 인증 전 관리자는 불가');
select pg_temp.logout();

-- 관리자 초대
select pg_temp.login_as(:'a', 'aal2');
select throws_ok($$ select public.admin_invite_creator_application('00000000-0000-0000-0000-0000000000c2') $$, '22023', '거절한 지원서는 초대할 수 없습니다. 상태를 바꾼 뒤 다시 시도하세요', '거절한 지원서는 초대 불가');
select matches((select public.admin_invite_creator_application('00000000-0000-0000-0000-0000000000c1') ->> 'code'), '^MATE-[0-9A-F]{8}$', '초대 코드 발급');
select is((select status::text from public.creator_applications where id = '00000000-0000-0000-0000-0000000000c1'), 'collaborating', '초대하면 협업 진행으로 바뀜');
select ok(exists(select 1 from public.audit_logs where action = 'creator_application.invite' and target_id = '00000000-0000-0000-0000-0000000000c1'), '감사 기록');
select is((select public.admin_invite_creator_application('00000000-0000-0000-0000-0000000000c1') ->> 'existing'), 'true', '다시 누르면 같은 코드를 돌려줌');
select is((select count(*)::int from public.invite_codes where creator_application_id = '00000000-0000-0000-0000-0000000000c1'), 1, '코드는 하나만');
select pg_temp.logout();

-- 가입: 코드를 쓰면 지원서에 연결됨
select code as inv from public.invite_codes where creator_application_id = '00000000-0000-0000-0000-0000000000c1' \gset
update public.app_settings set invite_only = true where id;
select lives_ok(format($$
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci_new@test.local',
          '{"nickname":"ciNewbie","invite_code":"%s","consents":{"terms_version":"v","privacy_version":"v","age_14_plus":true}}', now(), now()) $$, :'inv'),
  '초대 코드로 가입');
select is((select applicant_id from public.creator_applications where id = '00000000-0000-0000-0000-0000000000c1'), '00000000-0000-0000-0000-0000000000d1'::uuid, '지원서에 가입한 회원이 연결됨');

-- 미리 채우기: 본인 것만
select pg_temp.login_as('00000000-0000-0000-0000-0000000000d1');
select is((select public.my_creator_application_prefill() ->> 'name'), '초대 테스트', '가입한 본인은 자기 지원서 내용을 받음');
select pg_temp.logout();
select pg_temp.login_as(:'u');
select is(public.my_creator_application_prefill(), null::jsonb, '연결되지 않은 회원은 아무것도 못 받음');
select pg_temp.logout();

-- 이미 가입한 지원자는 다시 초대 불가
select pg_temp.login_as(:'a', 'aal2');
select throws_ok($$ select public.admin_invite_creator_application('00000000-0000-0000-0000-0000000000c1') $$, '22023', '이미 가입한 지원자입니다', '이미 가입한 지원자는 초대 불가');
select pg_temp.logout();

select * from finish();
rollback;
