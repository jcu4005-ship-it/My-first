-- 회원 탈퇴: 개인정보 삭제·익명화, 로그인 차단, 마지막 관리자는 탈퇴 불가
begin;
\ir _helpers.psql
select plan(8);

select pg_temp.create_member('wd1@test.local', 'wdUser') as u \gset
select pg_temp.create_member('wda@test.local', 'wdAdmin') as a \gset
select pg_temp.grant_role_direct(:'a', 'admin');

select pg_temp.login_anon();
select throws_ok($$ select public.withdraw_my_account() $$, '42501', null, '비로그인은 탈퇴 함수 실행 불가');
select pg_temp.logout();

select pg_temp.login_as(:'a');
select throws_ok($$ select public.withdraw_my_account() $$, 'P0001', null, '마지막 관리자는 탈퇴할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'u');
select lives_ok($$ select public.withdraw_my_account() $$, '회원 탈퇴');
select pg_temp.logout();
select is((select status::text from public.profiles where id = :'u'), 'withdrawn', '회원 상태 탈퇴');
select ok((select nickname like '탈퇴회원 %' and bio is null from public.profiles where id = :'u'), '닉네임 익명화');
select ok((select phone is null and birth_year is null from public.profile_private where user_id = :'u'), '연락처·출생연도 삭제');
select ok((select email like 'withdrawn+%@deleted.invalid' and banned_until > now() from auth.users where id = :'u'), '로그인 이메일 익명화·로그인 차단');
select ok(exists(select 1 from public.audit_logs where action = 'member.withdraw' and target_id = :'u'), '탈퇴 감사 기록');

select * from finish();
rollback;
