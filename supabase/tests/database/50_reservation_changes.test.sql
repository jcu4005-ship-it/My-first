-- 예약 취소·날짜 변경 요청: 고객 요청 → 사업자 승인/거절, 날짜 열림/닫힘 일관성, 직접 변경 금지
-- 대상 테이블: public.reservation_change_requests
begin;
\ir _helpers.psql
select plan(28);

select pg_temp.create_member('za@test.local', 'chgProv') as a \gset
select pg_temp.create_member('zc@test.local', 'chgCust') as c \gset
select pg_temp.create_member('zd@test.local', 'chgOther') as d \gset
select pg_temp.create_member('ze@test.local', 'chgAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '변경 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
-- 확정 예약 3건(미래 2, 과거 1) + 날짜 상태: 확정일·변경 후보 open (자리가 찼는지는 확정 수로 계산)
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '변경 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'c', :'today'::date + 20, '변경 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'c', :'today'::date - 3, '변경 상품', 'accepted', now());
insert into public.product_availability (product_id, day, state) values
 (:'pa', :'today'::date + 10, 'open'), (:'pa', :'today'::date + 20, 'open'),
 (:'pa', :'today'::date + 15, 'open'), (:'pa', :'today'::date + 30, 'open'), (:'pa', :'today'::date + 40, 'closed');
select id::text as r10 from public.product_reservations where event_day = :'today'::date + 10 \gset
select id::text as r20 from public.product_reservations where event_day = :'today'::date + 20 \gset
select id::text as rpast from public.product_reservations where event_day = :'today'::date - 3 \gset

-- 접근 제한
select pg_temp.login_anon();
select throws_ok($$ select * from public.reservation_change_requests $$, '42501', null, '비로그인은 요청 표를 읽을 수 없다');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'cancel') $$, :'r10'), '42501', null, '비로그인은 요청할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'cancel') $$, :'r10'), 'P0002', null, '남의 예약은 요청할 수 없다');
select pg_temp.logout();

-- 고객 요청 검증
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'refund') $$, :'r10'), '22023', null, '정해진 종류만 허용');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'cancel') $$, :'rpast'), '22023', '지난 예약은 취소·변경할 수 없어요', '지난 예약은 요청 불가');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'reschedule', %L::date) $$, :'r10', (:'today'::date + 11)::text), '22023', '그 날짜는 예약을 받지 않아요', '열리지 않은 날짜로는 변경 요청 불가');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'reschedule') $$, :'r10'), '22023', null, '변경은 새 날짜가 필요하다');
select set_config('t.c1', public.customer_request_reservation_change(:'r10'::uuid, 'reschedule', (:'today'::date + 15), '일정이 바뀌었어요')::text, false);
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'reschedule', %L::date) $$, :'r10', (:'today'::date + 15)::text), '22023', '이미 처리 중인 요청이 있어요', '예약당 처리 중인 요청은 1건');
select is((select status from public.my_reservation_changes() where request_id = current_setting('t.c1')::uuid), 'pending', '내 요청 목록에 대기로 보인다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.change_requested'), 1, '메이트에게 알림이 간다');

-- 직접 변경 금지
select throws_ok(format($$ update public.product_reservations set event_day = event_day + 1 where id = %L $$, :'r10'), '23514', null, '예약 날짜는 직접 바꿀 수 없다');
select throws_ok(format($$ update public.reservation_change_requests set kind = 'cancel', new_day = null where id = %L $$, current_setting('t.c1')), '23514', null, '접수한 요청 내용은 바꿀 수 없다');
select throws_ok(format($$ delete from public.reservation_change_requests where id = %L $$, current_setting('t.c1')), '42501', null, '요청은 삭제할 수 없다');

-- 사업자 처리
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.provider_respond_reservation_change(%L, 'approve') $$, current_setting('t.c1')), 'P0002', null, '다른 메이트는 처리할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select count(*)::int from public.provider_reservation_changes()), 1, '메이트는 대기 요청을 본다');
select throws_ok(format($$ select public.provider_respond_reservation_change(%L, 'maybe') $$, current_setting('t.c1')), '22023', null, '승인/거절만 가능');
select is(public.provider_respond_reservation_change(current_setting('t.c1')::uuid, 'approve', '확인했습니다'), 'approved', '날짜 변경을 승인한다');
select throws_ok(format($$ select public.provider_respond_reservation_change(%L, 'reject') $$, current_setting('t.c1')), '22023', '이미 처리된 요청이에요', '처리된 요청은 다시 처리할 수 없다');
select pg_temp.logout();
select is((select event_day from public.product_reservations where id = :'r10'::uuid), :'today'::date + 15, '예약 날짜가 바뀌었다');
select is(private.product_day_open(:'pa'::uuid, :'today'::date + 10), true, '옛 날짜는 다시 열린다');
select is(private.product_day_open(:'pa'::uuid, :'today'::date + 15), false, '새 날짜는 닫힌다');
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.change_approved'), 1, '고객에게 승인 알림이 간다');

-- 취소는 이제 승인 없이 바로 한다 (D-079, 새 규칙은 88번). 그 전에 보낸 취소 요청은 메이트가 끝까지 처리할 수 있다
create function pg_temp.old_cancel(p_id uuid, p_reason text) returns uuid language sql security definer as $$
  insert into public.reservation_change_requests (reservation_id, requested_by, kind, reason) select id, customer_id, 'cancel', p_reason from public.product_reservations where id = p_id returning id $$;
select pg_temp.login_as(:'c');
select set_config('t.c2', pg_temp.old_cancel(:'r20'::uuid, '사정이 생겼어요')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation_change(current_setting('t.c2')::uuid, 'reject', '일정상 어려워요'), 'rejected', '취소 요청을 거절한다');
select pg_temp.logout();
select is((select status from public.product_reservations where id = :'r20'::uuid), 'accepted', '거절하면 예약은 그대로 확정이다');
select pg_temp.login_as(:'c');
select set_config('t.c3', pg_temp.old_cancel(:'r20'::uuid, '다시 요청드려요')::text, false);
select lives_ok(format($$ select public.customer_withdraw_reservation_change(%L) $$, current_setting('t.c3')), '고객이 요청을 철회할 수 있다');
select set_config('t.c4', pg_temp.old_cancel(:'r20'::uuid, '그래도 취소하고 싶어요')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation_change(current_setting('t.c4')::uuid, 'approve', '취소 처리했습니다'), 'approved', '취소를 승인한다');
select pg_temp.logout();
select is((select status from public.product_reservations where id = :'r20'::uuid), 'cancelled', '예약이 취소로 바뀐다');
select is(private.product_day_open(:'pa'::uuid, :'today'::date + 20), true, '취소된 날짜는 다시 열린다');

select * from finish();
rollback;
