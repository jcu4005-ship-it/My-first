-- 운영팀 예약 취소: 관리자만, 확정·미래 예약만, 날짜 다시 열림, 양쪽 알림, 감사 기록
-- 대상 테이블: public.product_reservations (기본 규칙은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(8);

select pg_temp.create_member('aa6@test.local', 'acProv') as a \gset
select pg_temp.create_member('ac6@test.local', 'acCust') as c \gset
select pg_temp.create_member('ae6@test.local', 'acAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '운영 취소 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '운영 취소 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'c', :'today'::date - 2, '지난 예약', 'accepted', now());
insert into public.product_availability (product_id, day, state) values (:'pa', :'today'::date + 10, 'closed');
select id::text as r1 from public.product_reservations where product_title = '운영 취소 상품' \gset
select id::text as r2 from public.product_reservations where product_title = '지난 예약' \gset

select pg_temp.login_as(:'c');
select throws_ok($$ select public.admin_cancel_reservation('$$ || :'r1' || $$'::uuid, '고객이 시도합니다') $$, '42501', null, '일반 회원은 쓸 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select throws_ok($$ select public.admin_cancel_reservation('$$ || :'r1' || $$'::uuid, '짧') $$, '22023', null, '사유가 짧으면 거부');
select throws_ok($$ select public.admin_cancel_reservation('$$ || :'r2' || $$'::uuid, '지난 예약 취소 시도') $$, '22023', null, '지난 예약은 거부');
select lives_ok($$ select public.admin_cancel_reservation('$$ || :'r1' || $$'::uuid, '사업자 활동 중지로 취소') $$, '관리자는 취소할 수 있다');
select pg_temp.logout();
select is((select status from public.product_reservations where id = :'r1'::uuid), 'cancelled', '예약이 취소된다');
select is((select state from public.product_availability where product_id = :'pa'::uuid and day = :'today'::date + 10), 'open', '날짜가 다시 열린다');
select is((select count(*)::int from public.notifications where kind = 'reservation.admin_cancelled' and user_id in (:'a', :'c')), 2, '양쪽에 알림이 간다');
select is((select count(*)::int from public.audit_logs where action = 'reservation.admin_cancel' and target_id = :'r1'::uuid), 1, '감사 기록이 남는다');

select * from finish();
rollback;
