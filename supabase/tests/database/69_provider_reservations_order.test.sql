-- 사업자 예약 목록: 지난 예약이 200건 넘게 쌓여도 대기·앞으로의 예약이 잘리지 않는다
-- 대상 테이블: public.product_reservations (기본 규칙은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(3);

select pg_temp.create_member('oa9@test.local', 'ordProv') as a \gset
select pg_temp.create_member('oc9@test.local', 'ordCust') as c \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '정렬 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
-- 지난 확정 205건 (고객은 한 명이어도 날짜가 달라 중복이 아님)
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
select :'pa', :'va', :'a', :'c', :'today'::date - g, '지난 예약', 'accepted', now() from generate_series(1, 205) g;
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 30, '앞으로 확정', 'accepted', now());
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 40, '새 요청', 'requested');

select pg_temp.login_as(:'a');
select is((select product_title from public.provider_reservations() limit 1), '새 요청', '응답 대기가 맨 위에 온다');
select is((select count(*)::int from public.provider_reservations() where product_title = '앞으로 확정'), 1, '앞으로 있을 확정 예약이 잘리지 않는다');
select is((select product_title from public.provider_reservations() offset 1 limit 1), '앞으로 확정', '그다음이 가까운 앞으로의 예약이다');
select pg_temp.logout();

select * from finish();
rollback;
