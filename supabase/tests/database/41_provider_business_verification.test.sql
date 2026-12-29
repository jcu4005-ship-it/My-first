-- 사업자 메이트 입점·검증: 번호 검증·가림, 직접 접근 차단, 제출 조건, 중복 방지, 관리자 확인 4항목, 열람 기록,
-- 공개 조건, 판매 권한(can_sell), 사업자 정보 변경 신청, 이력 보존, 탈퇴 정리
-- 대상 테이블: public.provider_application_business, public.provider_business, public.provider_verification_events
begin;
\ir _helpers.psql
select plan(48);

select pg_temp.create_member('ba@test.local', 'bizA') as a \gset
select pg_temp.create_member('bb@test.local', 'bizB') as b \gset
select pg_temp.create_member('bd@test.local', 'bizAdmin') as d \gset
select pg_temp.grant_role_direct(:'d', 'admin');

create or replace function pg_temp.save_app() returns uuid language sql as $$
  select public.save_provider_application('emcee', '박사회', '따뜻하고 단정한 진행', '결혼식 사회 8년 경력의 사회자입니다. 하객 눈높이에 맞춘 진행을 합니다.', '웨딩홀 사회 300회, 야외 웨딩 50회 진행 경력', array['서울'], array['따뜻한'], 'https://example.com/portfolio', null, null, '기본 진행, 2부 진행, 레크리에이션 진행 서비스를 제공합니다.', true)
$$;

-- 번호 검증·가림
select ok(private.is_valid_business_number('1000000009'), '체크섬이 맞는 사업자번호는 통과한다');
select ok(not private.is_valid_business_number('1000000010'), '체크섬이 틀리면 거부한다');
select ok(not private.is_valid_business_number('12345'), '자릿수가 틀리면 거부한다');
select is(private.mask_business_number('1000000009'), '100-**-*****', '번호는 앞 3자리만 보이게 가린다');

-- 지원자 A: 사업자 정보 없이는 제출할 수 없다
select pg_temp.login_as(:'a');
select pg_temp.save_app();
select throws_ok($$ select public.submit_provider_application() $$, '22023', null, '사업자 정보 없이는 제출할 수 없다');
select throws_ok($$ select public.save_provider_business('individual', '1000000010', '박사회', '박사회', '서울시 강남구 1', '서울', '서비스업', null) $$, '22023', null, '체크섬이 틀린 번호는 저장되지 않는다');
select throws_ok($$ select public.save_provider_business('freelancer', '1000000009', '박사회', '박사회', '서울시 강남구 1', '서울', '서비스업', null) $$, '22023', null, '사업자 유형은 개인/법인만 허용한다');
select throws_ok($$ select public.save_provider_business('individual', '1000000009', '박사회', '박사회', '서울시 강남구 1', '지구', '서비스업', null) $$, '22023', null, '없는 지역은 저장되지 않는다');
select throws_ok(format($$ select public.save_provider_business('individual', '1000000009', '박사회', '박사회', '서울시 강남구 1', '서울', '서비스업', %L) $$, :'b' || '/x.pdf'), '22023', null, '남의 폴더 파일은 증빙으로 등록할 수 없다');
select lives_ok($$ select public.save_provider_business('individual', '100-00-00009', '박사회 스튜디오', '박사회', '서울특별시 강남구 테헤란로 1', '서울', '서비스업/행사 진행', null) $$, '증빙 파일 없이 정보만 임시 저장');
select throws_ok($$ select public.submit_provider_application() $$, '22023', null, '사업자등록증 파일이 없으면 제출할 수 없다');
select lives_ok(format($$ select public.save_provider_business('individual', '100-00-00009', '박사회 스튜디오', '박사회', '서울특별시 강남구 테헤란로 1', '서울', '서비스업/행사 진행', %L) $$, :'a' || '/biz.pdf'), '증빙 파일 위치 저장');

-- 직접 접근 차단
select throws_ok($$ select * from public.provider_application_business $$, '42501', null, '회원은 사업자 정보 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.provider_business $$, '42501', null, '확인된 사업자 표도 직접 읽을 수 없다');
select throws_ok($$ select * from public.provider_verification_events $$, '42501', null, '이력 표도 직접 읽을 수 없다');
select is((select business_number from public.my_provider_application_business()), '1000000009', '본인은 함수로 자기 번호를 볼 수 있다 (숫자만 저장)');
select pg_temp.logout();

select pg_temp.login_as(:'b');
select is((select count(*)::int from public.my_provider_application_business()), 0, '다른 회원은 남의 사업자 정보를 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_anon();
select throws_ok($$ select * from public.my_provider_business() $$, '42501', null, '비로그인은 사업자 함수를 쓸 수 없다');
select pg_temp.logout();

-- 제출 → 같은 번호의 중복 신청 차단
select pg_temp.login_as(:'a');
select lives_ok($$ select public.submit_provider_application() $$, '사업자 정보를 갖춰 제출');
select pg_temp.logout();
select set_config('t.app', (select id::text from public.provider_applications where applicant_id = :'a'), false);
select pg_temp.login_as(:'b');
select pg_temp.save_app();
select public.save_provider_business('corporate', '100-00-00009', '다른 회사', '대표', '서울특별시 중구 세종대로 1', '서울', '서비스업', :'b' || '/biz.pdf');
select throws_ok($$ select public.submit_provider_application() $$, '22023', '이미 등록되었거나 심사 중인 사업자입니다. 운영팀에 문의해 주세요', '같은 사업자번호로는 중복 제출할 수 없다 (누가 등록했는지는 알려주지 않는다)');
select pg_temp.logout();

-- 관리자: 열람과 기록
select pg_temp.login_as(:'b');
select throws_ok($$ select * from public.admin_provider_application_business(current_setting('t.app')::uuid) $$, '42501', null, '일반 회원은 관리자 열람 함수를 쓸 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select is((select masked_number from public.admin_provider_application_business(current_setting('t.app')::uuid)), '100-**-*****', '관리자 화면은 번호를 가려서 본다');
select throws_ok($$ select public.admin_reveal_business_number(current_setting('t.app')::uuid, '') $$, '22023', null, '번호 원문 열람은 사유가 필요하다');
select is(public.admin_reveal_business_number(current_setting('t.app')::uuid, '증빙과 대조하기 위해 열람'), '1000000009', '사유를 쓰면 원문을 볼 수 있다');
select is(public.admin_view_business_document(current_setting('t.app')::uuid), :'a' || '/biz.pdf', '증빙 열람 시 파일 위치를 받는다');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action in ('pii.reveal', 'pii.view_document') and target_id = current_setting('t.app')::uuid), 2, '번호 열람·증빙 열람이 감사 기록에 남는다');

-- 승인에는 확인 4항목이 모두 필요하다
select pg_temp.login_as(:'d', 'aal2');
select public.admin_review_provider_application(current_setting('t.app')::uuid, 'start_review', null);
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', null) $$, '22023', null, '확인 항목을 기록하지 않으면 승인할 수 없다');
select public.admin_record_business_check(current_setting('t.app')::uuid, true, true, false, true, '파일이 흐려서 확인 불가');
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', null) $$, '22023', null, '한 항목이라도 확인되지 않으면 승인할 수 없다');
select public.admin_record_business_check(current_setting('t.app')::uuid, true, true, true, true, '등록증·번호·상호·사업 상태를 확인했습니다');
select lives_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', null) $$, '4항목을 모두 확인하면 승인된다');
select pg_temp.logout();
select ok((select verified_by = :'d' and business_number = '1000000009' from public.provider_business where user_id = :'a'), '승인되면 확인된 사업자 정보가 만들어진다');
select ok(private.can_sell(:'a'), '승인 + 사업자 확인이 끝나면 판매할 수 있다');
select ok(not private.can_sell(:'b'), '입점하지 않은 회원은 판매할 수 없다');
select ok((select array_agg(event order by id) @> array['submitted', 'review_started', 'business_checked', 'approved'] from public.provider_verification_events where user_id = :'a'), '심사 이력이 순서대로 남는다');
select throws_ok($$ update public.provider_verification_events set note = 'x' $$, '42501', null, '이력은 고칠 수 없다');

-- 공개 조건: 사업자 확인이 없으면 승인 상태여도 공개되지 않는다
select pg_temp.login_anon();
select is((select count(*)::int from public.provider_profiles where status = 'approved'), 1, '사업자 확인이 끝난 메이트만 공개된다');
select pg_temp.logout();
savepoint s1;
delete from public.provider_business where user_id = :'a';
select pg_temp.login_anon();
select is((select count(*)::int from public.provider_profiles), 0, '사업자 확인이 없으면 승인 상태여도 공개되지 않는다');
select pg_temp.logout();
rollback to savepoint s1;

-- 사업자 정보 변경 신청: 심사 끝날 때까지 새 판매 중지, 프로필은 유지
select pg_temp.login_as(:'b');
select throws_ok($$ select public.submit_provider_business_change('individual', '1000000014', '상호', '대표', '서울특별시 중구 1', '서울', '서비스업', null) $$, '42501', null, '입점하지 않은 회원은 변경 신청을 할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select lives_ok(format($$ select public.submit_provider_business_change('corporate', '100-00-00014', '박사회 주식회사', '박사회', '서울특별시 서초구 1', '서울', '서비스업', %L) $$, :'a' || '/biz2.pdf'), '승인된 메이트가 사업자 정보 변경을 신청한다');
select throws_ok(format($$ select public.submit_provider_business_change('corporate', '100-00-00014', '박사회 주식회사', '박사회', '서울특별시 서초구 1', '서울', '서비스업', %L) $$, :'a' || '/biz2.pdf'), '22023', null, '진행 중인 변경 신청이 있으면 또 낼 수 없다');
select is((select can_sell from public.my_provider_business()), false, '변경 심사 중에는 새 판매가 멈춘다');
select is((select change_pending from public.my_provider_business()), true, '변경 심사 중임을 알 수 있다');
select pg_temp.logout();
select ok((select status = 'approved' from public.provider_profiles where user_id = :'a'), '변경 심사 중에도 기존 프로필은 그대로 유지된다');
select ok((select business_number = '1000000009' from public.provider_business where user_id = :'a'), '심사가 끝나기 전에는 기존 확인 정보가 유지된다');
select set_config('t.chg', (select id::text from public.provider_applications where applicant_id = :'a' and kind = 'business_change'), false);
select pg_temp.login_as(:'d', 'aal2');
select public.admin_review_provider_application(current_setting('t.chg')::uuid, 'start_review', null);
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.chg')::uuid, 'approve', null) $$, '22023', null, '변경 신청도 확인 항목 없이는 승인할 수 없다');
select public.admin_record_business_check(current_setting('t.chg')::uuid, true, true, true, true, '새 등록증을 확인했습니다');
select lives_ok($$ select public.admin_review_provider_application(current_setting('t.chg')::uuid, 'approve', null) $$, '변경 신청 승인');
select pg_temp.logout();
select ok((select business_number = '1000000014' and business_type = 'corporate' from public.provider_business where user_id = :'a'), '승인되면 확인된 사업자 정보가 바뀐다');
select ok(private.can_sell(:'a'), '변경이 승인되면 다시 판매할 수 있다');

-- 탈퇴: 사업자 정보와 증빙 위치가 지워진다
select pg_temp.login_as(:'a');
select public.withdraw_my_account();
select pg_temp.logout();
select is((select count(*)::int from public.provider_business where user_id = :'a') + (select count(*)::int from public.provider_application_business where application_id in (select id from public.provider_applications where applicant_id = :'a')), 0, '탈퇴하면 사업자 정보와 증빙 위치가 삭제된다');

select * from finish();
rollback;
