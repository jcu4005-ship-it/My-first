-- 누구나 가입 → 참가자 → 메이트 지원(가볍게) → 운영자 승인 → 프로그램 제출 → 운영자 심사(승인·보류·반려)
begin;
\ir _helpers.psql
select plan(23);

select pg_temp.create_member('of_mate@test.local', 'openMate') as h \gset
select pg_temp.create_member('of_part@test.local', 'openPart') as p \gset
select pg_temp.create_member('of_adm@test.local', 'openAdmin') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');

-- ---------- 1. 초대 코드 없이 가입 (초대 전용 끔) ----------
update public.app_settings set invite_only = false where id;
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'of_kakao@test.local',
        '{"provider":"kakao","providers":["kakao"]}', '{}', now(), now());
select pg_temp.login_as('00000000-0000-0000-0000-0000000000f1');
select lives_ok($$ select public.complete_social_signup('코드없는가입', 'v1', 'v2', 'v3', true, false, null) $$, '초대 코드 없이 간편 로그인 가입 완료');
select pg_temp.logout();
select is((select role::text from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000f1'), 'participant', '가입하면 자동으로 참가자');
select is((select count(*)::int from public.user_roles where user_id = :'p' and role = 'participant'), 1, '이메일 가입도 자동으로 참가자');
select is((select count(*)::int from public.user_roles where user_id = :'p' and role = 'host'), 0, '가입만으로는 메이트가 아님');

-- ---------- 2. 승인 전 참가자는 프로그램을 만들 수 없음, 참가자 기능은 그대로 ----------
select pg_temp.login_as(:'h');
select throws_ok($$ insert into public.meetups (host_id, category_slug, title, summary, description, price) values (auth.uid(), 'writing', '승인 전 모임 등록', '승인 전 모임 등록 요약입니다', '승인 전 모임 등록 상세 설명입니다.', 0) $$,
  '42501', null, '메이트 승인 전에는 프로그램을 만들 수 없다');

-- ---------- 3. 메이트 지원: 프로그램 기획안 없이도 제출 가능 ----------
select lives_ok($$ select public.save_host_application('오픈 메이트', '01011112222', null, '{}', '', '', '', '', null, '', null, '', '', '', true, '시간 가는 줄 모르고 하는 일입니다', '주변에서 자주 물어보는 일입니다') $$, '기획안 없이 저장');
select lives_ok($$ select public.submit_host_application() $$, '기획안 없이도 제출');
select throws_ok($$ select public.admin_review_host_application((select id from public.host_applications where applicant_id = auth.uid()), 'approve', null) $$, '42501', null, '스스로 승인할 수 없다');
select pg_temp.logout();
select set_config('t.app', (select id::text from public.host_applications where applicant_id = :'h'), false);

-- ---------- 4. 운영자: 메이트 심사 ----------
select pg_temp.login_as(:'adm', 'aal2');
select lives_ok($$ select public.admin_review_host_application(current_setting('t.app')::uuid, 'approve', null) $$, '운영자가 메이트 승인');
select pg_temp.logout();
select ok(exists(select 1 from public.user_roles where user_id = :'h' and role = 'host'), '승인되면 메이트 권한이 켜진다');
select ok(exists(select 1 from public.user_roles where user_id = :'h' and role = 'participant'), '참가자 권한은 그대로');

-- 승인되지 않은 회원(참가자)은 그대로 참가자 기능 사용
select pg_temp.login_as(:'p');
select is((select count(*)::int from public.meetups where host_id = :'p'), 0, '참가자는 프로그램이 없다(메이트 기능 없음)');
select pg_temp.logout();

-- ---------- 5. 프로그램 제출 → 운영자 심사 ----------
select pg_temp.login_as(:'h');
select lives_ok($$ insert into public.meetups (host_id, category_slug, title, summary, description, price, max_quantity_per_booking)
  values (auth.uid(), 'writing', '오픈 테스트 모임입니다', '오픈 테스트 모임의 요약입니다', '오픈 테스트 모임의 상세 설명입니다.', 0, 2) $$, '승인된 메이트는 프로그램을 만들 수 있다');
select pg_temp.logout();
select set_config('t.mid', id::text, false) from public.meetups where title = '오픈 테스트 모임입니다';
select pg_temp.login_as(:'h');
select lives_ok(format($$ insert into public.meetup_sessions (meetup_id, starts_at, ends_at, area, venue_name, address_detail, capacity)
  values (%L, now() + interval '5 days', now() + interval '5 days 2 hours', '성수동', '테스트 책방', '서울 성동구 비밀주소 1', 3) $$, current_setting('t.mid')::uuid), '일정 추가');
select is(public.host_set_meetup_status(current_setting('t.mid')::uuid, 'submit'), 'pending_review'::public.meetup_status, '프로그램 심사 요청');
select pg_temp.logout();

select pg_temp.login_as(:'p');
select throws_ok($$ select public.admin_review_meetup(current_setting('t.mid')::uuid, 'publish', null) $$, '42501', null, '일반 회원은 프로그램을 승인할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'adm', 'aal2');
select throws_ok($$ select public.admin_review_meetup(current_setting('t.mid')::uuid, 'hold', '짧') $$, '22023', null, '보류 사유 5자 미만 거부');
select is(public.admin_review_meetup(current_setting('t.mid')::uuid, 'hold', '대표 사진과 일정 설명을 더 적어 주세요'), 'rejected'::public.meetup_status, '보류(수정 요청)는 수정 가능한 상태로');
select pg_temp.logout();
select is((select review_hold from public.meetups where id = current_setting('t.mid')::uuid), true, '보류 표식이 켜진다');
select is((select count(*)::int from public.notifications where user_id = :'h' and title = '프로그램 수정 요청이 있어요'), 1, '메이트에게 수정 요청 알림');

select pg_temp.login_as(:'h');
select is(public.host_set_meetup_status(current_setting('t.mid')::uuid, 'submit'), 'pending_review'::public.meetup_status, '고친 뒤 다시 제출');
select pg_temp.logout();
select pg_temp.login_as(:'adm', 'aal2');
select is(public.admin_review_meetup(current_setting('t.mid')::uuid, 'publish', null), 'published'::public.meetup_status, '운영자 승인 → 공개');
select pg_temp.logout();
select is((select review_hold from public.meetups where id = current_setting('t.mid')::uuid), false, '공개되면 보류 표식이 꺼진다');

select * from finish();
rollback;
