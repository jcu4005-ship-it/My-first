-- 웨딩 메이트: 카테고리·공개 범위, 입점 지원서 흐름, 승인 시 공개 프로필·포트폴리오, 활동 중지·검증 수준, 탈퇴 정리
begin;
\ir _helpers.psql
select plan(34);

select pg_temp.create_member('pa@test.local', 'provA') as a \gset
select pg_temp.create_member('pb@test.local', 'provB') as b \gset
select pg_temp.create_member('pd@test.local', 'provAdmin') as d \gset
select pg_temp.grant_role_direct(:'d', 'admin');

-- 카테고리: 비로그인도 볼 수 있고 상위 직군은 12종이다
select pg_temp.login_anon();
select is((select count(*)::int from public.provider_categories where parent_slug is null), 12, '비로그인도 상위 직군 12종을 볼 수 있다');
select throws_ok($$ select * from public.provider_applications $$, '42501', null, '비로그인은 입점 지원서를 볼 수 없다');
select pg_temp.logout();

-- 지원자 A: 저장 → 필수 항목 누락 제출 실패 → 보완 후 제출
select pg_temp.login_as(:'a');
select lives_ok($$ select public.save_provider_application('emcee', '김사회', '따뜻하고 단정한 진행', '결혼식 사회 8년 경력의 사회자입니다. 하객 눈높이에 맞춘 진행을 합니다.', '웨딩홀 사회 300회, 야외 웨딩 50회 진행 경력', array['서울', '경기'], array['따뜻한'], '', '', '', '기본 진행, 2부 진행, 레크리에이션 진행 서비스를 제공합니다.', true) $$, '임시 저장');
select throws_ok($$ select public.submit_provider_application() $$, '22023', null, '작품 링크가 없으면 제출할 수 없다');
select lives_ok($$ select public.save_provider_application('emcee', '김사회', '따뜻하고 단정한 진행', '결혼식 사회 8년 경력의 사회자입니다. 하객 눈높이에 맞춘 진행을 합니다.', '웨딩홀 사회 300회, 야외 웨딩 50회 진행 경력', array['서울', '경기'], array['따뜻한'], 'https://example.com/portfolio', 'https://example.com/video', null, '기본 진행, 2부 진행, 레크리에이션 진행 서비스를 제공합니다.', true) $$, '링크를 채워 다시 저장');
select public.save_provider_business('individual', '100-00-00009', '김사회 스튜디오', '김사회', '서울특별시 강남구 테헤란로 1', '서울', '서비스업/행사 진행', :'a' || '/biz.pdf');
select throws_ok($$ select public.save_provider_application('no_such', 'x', '', '', '', null, null, '', '', '', '', false) $$, '22023', null, '없는 분야는 선택할 수 없다');
select lives_ok($$ select public.submit_provider_application() $$, '제출');
select throws_ok($$ select public.submit_provider_application() $$, 'P0002', null, '이미 제출했으면 다시 제출할 수 없다');
select pg_temp.logout();
select set_config('t.app', (select id::text from public.provider_applications where applicant_id = :'a'), false);

-- 다른 회원은 남의 지원서를 볼 수 없다
select pg_temp.login_as(:'b');
select is((select count(*)::int from public.provider_applications where applicant_id = :'a'), 0, '다른 회원은 남의 지원서를 볼 수 없다');
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', null) $$, '42501', null, '일반 회원은 심사할 수 없다');
select throws_ok($$ insert into public.provider_profiles (user_id, category_slug, display_name) values (auth.uid(), 'emcee', '직접입점') $$, '42501', null, '프로필을 직접 만들어 입점할 수 없다');
select pg_temp.logout();

-- 관리자는 2단계 인증(aal2)이 있어야 심사 가능
select pg_temp.login_as(:'d');
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'start_review', null) $$, '42501', null, '2단계 인증 없이는 심사할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select is(public.admin_review_provider_application(current_setting('t.app')::uuid, 'start_review', null), 'reviewing'::public.application_status, '심사 시작');
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'request_revision', '') $$, '22023', null, '수정 요청은 메모 필수');
select is(public.admin_review_provider_application(current_setting('t.app')::uuid, 'request_revision', '활동 지역을 더 구체적으로 적어 주세요'), 'revision_requested'::public.application_status, '수정 요청');
select pg_temp.logout();
select ok(exists(select 1 from public.notifications where user_id = :'a' and kind = 'provider.revision_requested'), '수정 요청 알림');

-- 지원자: 고쳐서 다시 제출 → 승인
select pg_temp.login_as(:'a');
select lives_ok($$ select public.save_provider_application('emcee', '김사회', '따뜻하고 단정한 진행', '결혼식 사회 8년 경력의 사회자입니다. 하객 눈높이에 맞춘 진행을 합니다.', '웨딩홀 사회 300회, 야외 웨딩 50회 진행 경력', array['서울 강남', '경기 성남'], array['따뜻한'], 'https://example.com/portfolio', 'https://example.com/video', null, '기본 진행, 2부 진행, 레크리에이션 진행 서비스를 제공합니다.', true) $$, '수정 후 저장');
select public.submit_provider_application();
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select public.admin_record_business_check(current_setting('t.app')::uuid, true, true, true, true, '사업자등록증과 번호를 대조했습니다');
select lives_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', null) $$, '승인');
select pg_temp.logout();
select ok((select status = 'approved' and verification_level = 'listed' and category_slug = 'emcee' from public.provider_profiles where user_id = :'a'),
  '승인되면 공개 프로필이 생기고 검증 수준은 단순 입점(listed)이다');
select is((select count(*)::int from public.provider_portfolio_items where provider_id = :'a'), 2, '지원서의 링크가 포트폴리오로 옮겨진다');
select ok(exists(select 1 from public.notifications where user_id = :'a' and kind = 'provider.approved'), '승인 알림');

-- 공개 열람: 비로그인도 승인된 메이트와 포트폴리오를 볼 수 있다. 개인 정보는 없다
select pg_temp.login_anon();
select is((select count(*)::int from public.provider_profiles where status = 'approved'), 1, '비로그인도 승인된 메이트를 볼 수 있다');
select is((select count(*)::int from public.provider_portfolio_items), 2, '비로그인도 포트폴리오를 볼 수 있다');
select throws_ok($$ select reviewed_by from public.provider_profiles $$, '42501', null, '심사자 정보는 공개되지 않는다');
select pg_temp.logout();

-- 메이트 본인: 프로필 수정·포트폴리오 추가/삭제. 남은 지울 수 없다
select pg_temp.login_as(:'a');
select lives_ok($$ select public.update_my_provider_profile('진심을 담은 진행', '결혼식 사회 8년 경력의 사회자입니다.', '웨딩홀 사회 300회', array['서울'], array['따뜻한', '유쾌한'], 'kim_emcee') $$, '프로필 수정');
select lives_ok($$ select public.add_provider_portfolio_item('photo', 'https://example.com/p1.jpg', '본식 사진', '') $$, '포트폴리오 추가');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select throws_ok($$ select public.add_provider_portfolio_item('photo', 'https://example.com/x.jpg', '', '') $$, '42501', null, '메이트가 아니면 포트폴리오를 추가할 수 없다');
select throws_ok($$ select public.delete_provider_portfolio_item((select id from public.provider_portfolio_items limit 1)) $$, 'P0002', null, '남의 포트폴리오는 지울 수 없다');
select pg_temp.logout();

-- 관리자: 검증 수준 변경(사유 필수), 활동 중지 → 비로그인에서 숨김 → 재개
select pg_temp.login_as(:'d', 'aal2');
select throws_ok($$ select public.admin_set_provider_verification(auth.uid(), 'portfolio', 'x') $$, '22023', null, '검증 수준 변경은 사유 필수');
select lives_ok(format($$ select public.admin_set_provider_verification(%L, 'portfolio', '경력 증빙과 실제 영상을 확인했습니다') $$, :'a'), '검증 수준 변경');
select lives_ok(format($$ select public.admin_set_provider_active(%L, false, '고객 신고 확인 중입니다') $$, :'a'), '활동 중지');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select count(*)::int from public.provider_profiles), 0, '중지된 메이트는 비로그인에게 보이지 않는다');
select pg_temp.logout();

-- 탈퇴: 메이트 정보·포트폴리오가 정리된다
select pg_temp.login_as(:'a');
select public.withdraw_my_account();
select pg_temp.logout();
select ok((select display_name = '탈퇴한 메이트' and bio = '' and status = 'suspended' from public.provider_profiles where user_id = :'a'), '탈퇴하면 메이트 프로필이 비워진다');
select is((select count(*)::int from public.provider_portfolio_items where provider_id = :'a'), 0, '탈퇴하면 포트폴리오가 삭제된다');

select * from finish();
rollback;
