-- 사업자 화면용 패키지 구성 개수: 본인 예약만, 개수만 노출
-- 대상 테이블: public.product_orders (표 접근 거부는 45번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(4);

select pg_temp.create_member('ga@test.local', 'pkgProvA') as a \gset
select pg_temp.create_member('gb@test.local', 'pkgProvB') as b \gset
select pg_temp.create_member('gc@test.local', 'pkgCust') as c \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회'), (:'b', 'emcee', '촬영가');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee'), (:'b', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
select id::text as pb from public.products where provider_id = :'b' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy) values
 (:'pa', 1, '상품 A', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능'),
 (:'pb', 1, '상품 B', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select id::text as vb from public.product_versions where product_id = :'pb' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '상품 A', 'requested'),
 (:'pb', :'vb', :'b', :'c', :'today'::date + 10, '상품 B', 'requested'),
 (:'pa', :'va', :'a', :'c', :'today'::date + 20, '단독 A', 'requested');
insert into public.product_orders (customer_id, event_day) values (:'c', :'today'::date + 10);
select id::text as o1 from public.product_orders \gset
insert into public.product_order_items (order_id, reservation_id, position)
select :'o1'::uuid, id, case product_title when '상품 A' then 0 else 1 end from public.product_reservations where product_title in ('상품 A', '상품 B');

select pg_temp.login_as(:'a');
select is((select count(*)::int from public.provider_reservation_package_sizes()), 1, '메이트는 자기 예약 중 패키지 소속만 본다');
select is((select package_size from public.provider_reservation_package_sizes()), 2, '구성 개수만 알려 준다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select count(*)::int from public.provider_reservation_package_sizes()), 0, '고객에게는 아무것도 나오지 않는다');
select pg_temp.logout();
select pg_temp.login_anon();
select throws_ok($$ select * from public.provider_reservation_package_sizes() $$, '42501', null, '비로그인은 호출할 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
