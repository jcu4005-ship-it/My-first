-- 상품 예약 요청: 직접 접근 차단, 요청 검증, 수락(같은 날 중복 확정 불가·나머지 자동 거절), 거절, 취소, 상태 전이 고정, 탈퇴 정리
-- 대상 테이블: public.product_reservations
begin;
\ir _helpers.psql
select plan(57);
update public.app_settings set answer_deadline_enabled = true where id; -- 답변 기한이 켜진 때의 규칙까지 확인한다

select pg_temp.create_member('ra@test.local', 'rsvProvA') as a \gset
select pg_temp.create_member('rb@test.local', 'rsvProvB') as b \gset
select pg_temp.create_member('rc@test.local', 'rsvCustC') as c \gset
select pg_temp.create_member('rd@test.local', 'rsvCustD') as d \gset
select pg_temp.create_member('re@test.local', 'rsvAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');

create or replace function pg_temp.make_provider(p_user uuid, p_cat text, p_name text, p_number text, p_admin uuid)
returns void language sql as $$
  insert into public.provider_profiles (user_id, category_slug, display_name) values (p_user, p_cat, p_name);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name,
                                        business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', p_number, p_name, p_name, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_admin);
$$;
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e');

-- 공개 상품 A(옵션 2개, 사업자 a), 비공개 상품 B(사업자 b)
insert into public.products (provider_id, category_slug) values (:'a', 'emcee'), (:'b', 'singer');
select p.id::text as pa, p.slug as sa from public.products p where p.provider_id = :'a' \gset
select p.id::text as pb, p.slug as sb from public.products p where p.provider_id = :'b' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '공개 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능'),
       (:'pb', 1, '비공개 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 200000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
insert into public.product_version_options (version_id, position, name, extra_price) values (:'va', 0, '리허설 추가', 50000), (:'va', 1, '영어 진행', 100000);
update public.product_versions set status = 'submitted', submitted_at = now() where product_id = :'pa';
update public.product_versions set status = 'approved', reviewed_at = now() where product_id = :'pa';
update public.products set published_version_id = :'va' where id = :'pa';
select (now() at time zone 'Asia/Seoul')::date as today \gset
-- 상품 A: 날짜 +10, +11, +12 열림
insert into public.product_availability (product_id, day, state)
select :'pa', :'today'::date + g, 'open' from generate_series(10, 12) g;

-- 1. 직접 접근 차단 ----------------------------------------------------------------------------
select pg_temp.login_anon();
select throws_ok($$ select * from public.product_reservations $$, '42501', null, '비로그인은 예약 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date + 10), '42501', null, '비로그인은 예약을 요청할 수 없다');
select throws_ok($$ select public.my_reservations() $$, '42501', null, '비로그인은 예약 내역을 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.product_reservations $$, '42501', null, '로그인 회원도 예약 표를 직접 읽을 수 없다');
select throws_ok($$ insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), current_date, 'x') $$,
  '42501', null, '로그인 회원도 예약 표에 직접 쓸 수 없다');
select is((select count(*)::int from public.provider_reservations()), 0, '메이트가 아닌 회원의 받은 요청 목록은 비어 있다');

-- 2. 요청 검증 ---------------------------------------------------------------------------------
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sb', :'today'::date + 10), 'P0002', null, '비공개 상품에는 요청할 수 없다');
select throws_ok(format($$ select public.customer_request_reservation('nothing', %L::date) $$, :'today'::date + 10), 'P0002', null, '없는 상품에는 요청할 수 없다');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date + 20), '22023', '메이트가 열어 둔 날짜만 요청할 수 있어요', '열리지 않은 날짜는 요청할 수 없다');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date - 1), '22023', null, '지난 날짜는 요청할 수 없다');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date, array['없는옵션']) $$, :'sa', :'today'::date + 10), '22023', null, '없는 옵션은 고를 수 없다');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date, '{}', repeat('가', 1001)) $$, :'sa', :'today'::date + 10), '22023', null, '요청 내용이 1000자를 넘으면 거절한다');
select set_config('t.r1', public.customer_request_reservation(:'sa', :'today'::date + 10, array['리허설 추가'], '  봄 야외 결혼식이에요  ')::text, false);
select is((select status from public.my_reservations() where id = current_setting('t.r1')::uuid), 'requested', '요청하면 응답 대기 상태가 된다');
select is((select customer_note from public.my_reservations() where id = current_setting('t.r1')::uuid), '봄 야외 결혼식이에요', '요청 내용은 앞뒤 공백이 정리된다');
select is((select selected_options->0->>'extra_price' from public.my_reservations() where id = current_setting('t.r1')::uuid), '50000', '고른 옵션의 가격이 요청 시점 값으로 저장된다');
select is((select product_title from public.my_reservations() where id = current_setting('t.r1')::uuid), '공개 상품', '요청 시점의 상품명이 저장된다');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date + 10), '22023', '같은 날짜로 이미 요청했어요', '같은 날짜로 중복 요청할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.requested'), 1, '메이트에게 새 요청 알림이 간다');

-- 사업자 본인은 자기 상품에 요청할 수 없다
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date + 11), '22023', '내 상품에는 예약을 요청할 수 없어요', '메이트는 자기 상품에 요청할 수 없다');
select pg_temp.logout();

-- 두 번째 고객 D도 같은 날짜로 요청 (수락 전에는 여러 요청이 가능)
select pg_temp.login_as(:'d');
select set_config('t.r2', public.customer_request_reservation(:'sa', :'today'::date + 10)::text, false);
select set_config('t.r3', public.customer_request_reservation(:'sa', :'today'::date + 11)::text, false);
select is((select count(*)::int from public.my_reservations()), 2, '고객 D의 내역은 D 것만 2건이다');
select is((select count(*)::int from public.my_reservations() where id = current_setting('t.r1')::uuid), 0, '다른 고객의 요청은 내역에 보이지 않는다');
select throws_ok(format($$ select public.customer_cancel_reservation(%L) $$, current_setting('t.r1')), 'P0002', null, '다른 고객의 요청은 취소할 수 없다');
select pg_temp.logout();

-- 3. 사업자: 받은 요청과 권한 -------------------------------------------------------------------
select pg_temp.login_as(:'b');
select is((select count(*)::int from public.provider_reservations()), 0, '다른 메이트는 받은 요청이 보이지 않는다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept') $$, current_setting('t.r1')), 'P0002', null, '다른 메이트는 수락할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select count(*)::int from public.provider_reservations('requested')), 3, '메이트는 받은 요청 3건을 본다');
select is((select customer_nickname from public.provider_reservations() where id = current_setting('t.r1')::uuid), 'rsvCustC', '요청한 고객의 닉네임이 보인다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'maybe') $$, current_setting('t.r1')), '22023', null, '수락·거절 외의 동작은 거부한다');

-- 4. 수락: 날짜가 닫히고, 같은 날 다른 요청은 자동 거절 -----------------------------------------------------
select is(public.provider_respond_reservation(current_setting('t.r1')::uuid, 'accept', '확인했어요'), 'accepted', '수락하면 accepted를 돌려준다');
select is((select status from public.provider_reservations() where id = current_setting('t.r1')::uuid), 'accepted', '요청이 확정 상태가 된다');
select is((select status from public.provider_reservations() where id = current_setting('t.r2')::uuid), 'declined', '같은 날 다른 요청은 자동 거절된다');
select is((select provider_note from public.provider_reservations() where id = current_setting('t.r2')::uuid), '같은 날 다른 예약이 확정되었어요', '자동 거절 사유가 기록된다');
select is((select status from public.provider_reservations() where id = current_setting('t.r3')::uuid), 'requested', '다른 날짜의 요청은 그대로 대기다');
select is((select count(*)::int from public.public_product_open_days(:'sa') d where d = :'today'::date + 10), 0, '확정된 날짜는 고객에게 마감으로 보인다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'decline') $$, current_setting('t.r1')), '22023', '이미 처리된 요청이에요', '처리된 요청은 다시 처리할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'reservation.accepted' and user_id = :'c'), 1, '확정되면 고객에게 알림이 간다');
select is((select count(*)::int from public.notifications where kind = 'reservation.declined' and user_id = :'d'), 1, '자동 거절된 고객에게도 알림이 간다');
select pg_temp.login_anon();
select is((select array_agg(day order by day) from public.public_product_open_days(:'sa')), array[:'today'::date + 11, :'today'::date + 12], '확정된 날짜는 고객에게 열린 날짜로 보이지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date + 10), '22023', '메이트가 열어 둔 날짜만 요청할 수 있어요', '확정된 날짜에는 새 요청을 할 수 없다');
select throws_ok(format($$ select public.customer_cancel_reservation(%L) $$, current_setting('t.r1')), '22023', '확정된 예약은 취소 화면에서 취소 정책을 확인한 뒤 취소해 주세요', '확정된 예약은 요청 취소로 지나칠 수 없다. 정책을 확인하는 취소 함수를 쓴다 (D-079)');
select pg_temp.logout();

-- 5. 거절·취소 ----------------------------------------------------------------------------------
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(current_setting('t.r3')::uuid, 'decline', '그날은 일정이 있어요'), 'declined', '거절할 수 있다');
select is((select provider_note from public.provider_reservations() where id = current_setting('t.r3')::uuid), '그날은 일정이 있어요', '거절 사유가 기록된다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select is((select provider_note from public.my_reservations() where id = current_setting('t.r3')::uuid), '그날은 일정이 있어요', '고객은 거절 사유를 본다');
select set_config('t.r4', public.customer_request_reservation(:'sa', :'today'::date + 12)::text, false);
select lives_ok(format($$ select public.customer_cancel_reservation(%L) $$, current_setting('t.r4')), '응답 전 요청은 고객이 취소할 수 있다');
select is((select status from public.my_reservations() where id = current_setting('t.r4')::uuid), 'cancelled', '취소되면 cancelled 상태다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'reservation.cancelled' and user_id = :'a'), 1, '메이트에게 취소 알림이 간다');

-- 6. 수락 조건: 지난 날짜·닫힌 날짜·판매 중지 ------------------------------------------------------------
-- (지난 날짜 요청은 함수로는 만들 수 없으므로 시험용으로 직접 넣는다)
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title)
values (:'pa', :'va', :'a', :'c', :'today'::date - 3, '공개 상품'), (:'pa', :'va', :'a', :'d', :'today'::date + 40, '공개 상품'), (:'pa', :'va', :'a', :'c', :'today'::date + 41, '공개 상품');
select id::text as rpast from public.product_reservations where event_day = :'today'::date - 3 \gset
select id::text as rclosed from public.product_reservations where event_day = :'today'::date + 40 \gset
select id::text as rsusp from public.product_reservations where event_day = :'today'::date + 41 \gset
insert into public.product_availability (product_id, day, state) values (:'pa', :'today'::date + 41, 'open');
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept') $$, :'rpast'), '22023', '답변 기한이 지나 마감된 요청입니다', '지난 날짜의 요청은 수락할 수 없다');
select is((select is_past from public.provider_reservations() where id = :'rpast'::uuid), true, '지난 날짜의 요청은 지난 날짜로 표시된다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept') $$, :'rclosed'), '22023', null, '열려 있지 않은 날짜의 요청은 수락할 수 없다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'decline') $$, :'rpast'), '22023', '답변 기한이 지나 마감된 요청입니다', '지난 날짜의 요청은 거절도 할 수 없다. 자동으로 마감된다 (D-078)');
select pg_temp.logout();
update public.products set status = 'suspended' where id = :'pa'::uuid;
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept') $$, :'rsusp'), '22023', null, '판매 중지된 상품의 요청은 수락할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa', :'today'::date + 12), 'P0002', null, '판매 중지된 상품에는 새 요청을 할 수 없다');
select pg_temp.logout();
update public.products set status = 'active' where id = :'pa'::uuid;

-- 7. 상태 전이·기본 정보 고정·삭제 금지·중복 확정 방지 (DB 직접 변경으로 시험) ------------------------------------------
select throws_ok(format($$ update public.product_reservations set status = 'accepted' where id = %L $$, current_setting('t.r3')), '23514', null, '거절된 요청을 다시 확정으로 바꿀 수 없다');
select throws_ok(format($$ update public.product_reservations set event_day = event_day + 1 where id = %L $$, current_setting('t.r1')), '23514', null, '확정된 요청의 날짜를 바꿀 수 없다');
select throws_ok(format($$ delete from public.product_reservations where id = %L $$, current_setting('t.r1')), '42501', null, '예약 요청은 삭제할 수 없다');
select throws_ok(format($$ insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status) values (%L, %L, %L, %L, %L::date, 'x', 'accepted') $$,
  :'pa', :'va', :'a', :'d', :'today'::date + 10), '23505', null, '같은 상품·날짜에 확정을 두 건 둘 수 없다(유일 인덱스)');

-- 8. 탈퇴 정리 -----------------------------------------------------------------------------------
update public.profiles set status = 'withdrawn' where id = :'d';
select is((select count(*)::int from public.product_reservations where customer_id = :'d' and status = 'requested'), 0, '고객이 탈퇴하면 대기 요청은 남지 않는다');
select is((select status from public.product_reservations where id = current_setting('t.r1')::uuid), 'accepted', '확정된 예약은 탈퇴와 무관하게 남는다');

select * from finish();
rollback;
