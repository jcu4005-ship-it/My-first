-- 사업자의 확정 예약 직접 취소: 사유 필수, 본인 예약만, 날짜 다시 열림, 대기 요청 정리, 알림·감사 기록
-- 대상 테이블: public.product_reservations (기본 규칙은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(14);

select pg_temp.create_member('ca@test.local', 'pcProv') as a \gset
select pg_temp.create_member('cc@test.local', 'pcCust') as c \gset
select pg_temp.create_member('cd@test.local', 'pcOther') as d \gset
select pg_temp.create_member('ce@test.local', 'pcAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '취소 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '취소 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'c', :'today'::date + 12, '취소 상품', 'requested', null),
 (:'pa', :'va', :'a', :'c', :'today'::date - 2, '취소 상품', 'accepted', now());
insert into public.product_availability (product_id, day, state) values (:'pa', :'today'::date + 10, 'closed');
select id::text as r1 from public.product_reservations where event_day = :'today'::date + 10 \gset
select id::text as rq from public.product_reservations where status = 'requested' \gset
select id::text as rp from public.product_reservations where event_day = :'today'::date - 2 \gset
insert into public.reservation_change_requests (reservation_id, requested_by, kind, reason) values (:'r1', :'c', 'cancel', '대기 요청');
insert into public.reservation_quotes (reservation_id, proposed_by, amount) values (:'r1', :'a', 300000);

select pg_temp.login_anon();
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '불가피한 사정이 생겼습니다') $$, :'r1'), '42501', null, '비로그인은 취소할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '고객이 사업자 취소를 시도') $$, :'r1'), 'P0002', null, '고객은 사업자 취소를 쓸 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '다른 사업자가 시도합니다') $$, :'r1'), 'P0002', null, '다른 사업자는 취소할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '짧') $$, :'r1'), '22023', null, '사유가 짧으면 거부');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '불가피한 사정이 생겼습니다') $$, :'rq'), '22023', '확정된 예약만 취소할 수 있어요', '확정 전 예약은 취소할 수 없다(거절 사용)');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '불가피한 사정이 생겼습니다') $$, :'rp'), '22023', '지난 예약은 취소할 수 없어요', '지난 예약은 취소할 수 없다');
select lives_ok(format($$ select public.provider_cancel_reservation(%L, '불가피한 사정이 생겼습니다') $$, :'r1'), '확정 예약을 취소한다');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '불가피한 사정이 생겼습니다') $$, :'r1'), '22023', '확정된 예약만 취소할 수 있어요', '이미 취소된 예약은 다시 취소할 수 없다');
select pg_temp.logout();

select is((select status from public.product_reservations where id = :'r1'::uuid), 'cancelled', '예약이 취소 상태가 된다');
select is((select state from public.product_availability where product_id = :'pa'::uuid and day = :'today'::date + 10), 'open', '날짜가 다시 열린다');
select is((select status from public.reservation_change_requests where reservation_id = :'r1'::uuid), 'withdrawn', '처리 중이던 변경 요청은 정리된다');
select is((select status from public.reservation_quotes where reservation_id = :'r1'::uuid), 'withdrawn', '대기 중이던 금액 제안은 정리된다');
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.provider_cancelled'), 1, '고객에게 알림이 간다');
select is((select count(*)::int from public.notifications where user_id = :'e' and kind = 'admin.provider_cancelled'), 1, '운영팀에도 알림이 간다');

select * from finish();
rollback;
