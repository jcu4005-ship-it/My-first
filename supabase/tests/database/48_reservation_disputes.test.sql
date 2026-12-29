-- 예약 분쟁: 당사자만 접수, 확정 예약만, 중복 방지, 상대방 의견 1회, 운영팀 처리(상태 전이·기록·알림), 금전 처리 없음
-- 대상 테이블: public.product_disputes
begin;
\ir _helpers.psql
select plan(37);

select pg_temp.create_member('xa@test.local', 'dspProvA') as a \gset
select pg_temp.create_member('xc@test.local', 'dspCustC') as c \gset
select pg_temp.create_member('xd@test.local', 'dspCustD') as d \gset
select pg_temp.create_member('xe@test.local', 'dspAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');

insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '분쟁 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', :'today'::date - 2, '분쟁 상품', 'accepted', now()),
       (:'pa', :'va', :'a', :'c', :'today'::date + 5, '분쟁 상품', 'requested', null);
select id::text as r1 from public.product_reservations where status = 'accepted' \gset
select id::text as rq from public.product_reservations where status = 'requested' \gset

-- 1. 접근 제한 ----------------------------------------------------------------------------------
select pg_temp.login_anon();
select throws_ok($$ select * from public.product_disputes $$, '42501', null, '비로그인은 신고 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'quality', '진행이 약속과 달랐습니다 확인 부탁드려요') $$, :'r1'), '42501', null, '비로그인은 신고할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok($$ select * from public.product_disputes $$, '42501', null, '로그인 회원도 신고 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'quality', '진행이 약속과 달랐습니다 확인 부탁드려요') $$, :'r1'), 'P0002', null, '예약 당사자가 아니면 신고할 수 없다');
select is((select count(*)::int from public.my_reservation_disputes()), 0, '당사자가 아닌 회원은 신고가 보이지 않는다');
select throws_ok($$ select public.admin_list_reservation_disputes() $$, '42501', null, '일반 회원은 운영 신고 목록을 볼 수 없다');
select pg_temp.logout();

-- 2. 접수 검증 ----------------------------------------------------------------------------------
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'quality', '진행이 약속과 달랐습니다 확인 부탁드려요') $$, :'rq'), '22023', '확정된 예약만 신고할 수 있어요', '확정되지 않은 예약은 신고할 수 없다');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'refund', '진행이 약속과 달랐습니다 확인 부탁드려요') $$, :'r1'), '22023', '신고 종류를 골라 주세요', '정해진 종류 외에는 거부한다');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'quality', '짧아요') $$, :'r1'), '22023', null, '내용이 10자 미만이면 거부한다');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'quality', repeat('가', 1001)) $$, :'r1'), '22023', null, '내용이 1000자를 넘으면 거부한다');
select set_config('t.d1', public.open_reservation_dispute(:'r1'::uuid, 'quality', '  진행이 약속과 달랐습니다 확인 부탁드려요  ')::text, false);
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'other', '같은 예약으로 또 신고합니다 확인해 주세요') $$, :'r1'), '22023', '이미 접수한 신고가 처리 중이에요', '같은 예약으로 처리 중인 신고를 또 열 수 없다');
select is((select i_opened from public.my_reservation_disputes() where dispute_id = current_setting('t.d1')::uuid), true, '신고한 사람은 자기가 접수한 것으로 보인다');
select throws_ok(format($$ select public.respond_reservation_dispute(%L, '제가 쓴 신고에 제가 답합니다') $$, current_setting('t.d1')), 'P0002', null, '신고한 본인은 상대방 의견을 쓸 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'dispute.opened'), 1, '상대방(사업자)에게 신고 알림이 간다');

-- 3. 상대방 의견 -------------------------------------------------------------------------------
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.respond_reservation_dispute(%L, '남의 신고에 의견을 씁니다') $$, current_setting('t.d1')), 'P0002', null, '당사자가 아니면 의견을 쓸 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select body from public.my_reservation_disputes() where dispute_id = current_setting('t.d1')::uuid), '진행이 약속과 달랐습니다 확인 부탁드려요', '상대방도 신고 내용을 본다(앞뒤 공백 정리됨)');
select is((select i_opened from public.my_reservation_disputes() where dispute_id = current_setting('t.d1')::uuid), false, '상대방에게는 접수한 것이 아닌 것으로 보인다');
select throws_ok(format($$ select public.respond_reservation_dispute(%L, '네') $$, current_setting('t.d1')), '22023', null, '의견이 2자 미만이면 거부한다');
select lives_ok(format($$ select public.respond_reservation_dispute(%L, '사전에 안내드린 범위 안에서 진행했습니다') $$, current_setting('t.d1')), '상대방이 의견을 남길 수 있다');
select throws_ok(format($$ select public.respond_reservation_dispute(%L, '의견을 한 번 더 남깁니다') $$, current_setting('t.d1')), '22023', '의견은 한 번만 남길 수 있어요', '의견은 한 번만 남길 수 있다');
select pg_temp.logout();

-- 4. 운영: 목록·처리 -----------------------------------------------------------------------------------
select pg_temp.login_as(:'e', 'aal1');
select throws_ok($$ select public.admin_list_reservation_disputes() $$, '42501', null, '2단계 인증 전에는 운영 신고 목록을 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select is((select count(*)::int from public.admin_list_reservation_disputes('open')), 1, '운영팀은 접수된 신고를 본다');
select is((select counter_statement from public.admin_list_reservation_disputes() limit 1), '사전에 안내드린 범위 안에서 진행했습니다', '운영팀은 양쪽 의견을 함께 본다');
select is((select open_disputes from public.admin_list_product_reservations('accepted') where reservation_id = :'r1'::uuid), 1::bigint, '운영 예약 조회에 진행 중인 신고 수가 보인다');
select throws_ok(format($$ select public.admin_handle_reservation_dispute(%L, 'resolved', '') $$, current_setting('t.d1')), '22023', '처리 메모를 입력하세요', '메모 없이는 처리할 수 없다');
select throws_ok(format($$ select public.admin_handle_reservation_dispute(%L, 'refunded', '환불 처리') $$, current_setting('t.d1')), '22023', null, '정해진 상태 외(예: 환불)는 처리할 수 없다');
select lives_ok(format($$ select public.admin_handle_reservation_dispute(%L, 'in_review', '양쪽 확인 중입니다') $$, current_setting('t.d1')), '검토 중으로 바꿀 수 있다');
select throws_ok(format($$ select public.admin_handle_reservation_dispute(%L, 'in_review', '또 검토 중') $$, current_setting('t.d1')), '22023', '이미 그 상태예요', '같은 상태로 다시 바꿀 수 없다');
select lives_ok(format($$ select public.admin_handle_reservation_dispute(%L, 'resolved', '양쪽 합의로 마무리되었습니다') $$, current_setting('t.d1')), '해결로 처리할 수 있다');
select throws_ok(format($$ select public.admin_handle_reservation_dispute(%L, 'dismissed', '다시 처리') $$, current_setting('t.d1')), '22023', '이미 처리가 끝난 신고예요', '끝난 신고는 다시 처리할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'dispute.closed' and user_id in (:'a', :'c')), 2, '처리가 끝나면 양쪽에 알림이 간다');
select is((select count(*)::int from public.audit_logs where action = 'dispute.resolved' and target_id = current_setting('t.d1')::uuid), 1, '운영 처리는 감사 로그에 남는다');

-- 5. 처리 후 공개 범위·재접수·변경 금지 -------------------------------------------------------------------
select pg_temp.login_as(:'c');
select is((select admin_note from public.my_reservation_disputes() where dispute_id = current_setting('t.d1')::uuid), '양쪽 합의로 마무리되었습니다', '처리가 끝나면 당사자가 운영 메모를 본다');
select lives_ok(format($$ select public.open_reservation_dispute(%L, 'communication', '처리 후에도 연락이 되지 않아 다시 신고합니다') $$, :'r1'), '처리가 끝난 뒤에는 다시 신고할 수 있다');
select pg_temp.logout();
select throws_ok(format($$ update public.product_disputes set status = 'open' where id = %L $$, current_setting('t.d1')), '23514', null, '끝난 신고를 다시 열 수 없다');
select throws_ok(format($$ update public.product_disputes set body = '내용을 바꿉니다 바꿀 수 없어요' where id = %L $$, current_setting('t.d1')), '23514', null, '접수한 내용은 바꿀 수 없다');
select throws_ok(format($$ delete from public.product_disputes where id = %L $$, current_setting('t.d1')), '42501', null, '신고는 삭제할 수 없다');

select * from finish();
rollback;
