-- 남용 방지: 응답 대기 요청 20건 상한 (다른 고객·확정 예약은 영향 없음)
-- 대상 테이블: public.product_reservations (기본 규칙은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(3);

select pg_temp.create_member('la8@test.local', 'limProv') as a \gset
select pg_temp.create_member('lc8@test.local', 'limCust') as c \gset
select pg_temp.create_member('ld8@test.local', 'limCust2') as d \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '상한 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status)
select :'pa', :'va', :'a', :'c', :'today'::date + g, '상한 상품', 'requested' from generate_series(1, 20) g;

select throws_ok($$ insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status)
  select product_id, version_id, provider_id, customer_id, event_day + 100, product_title, 'requested' from public.product_reservations limit 1 $$,
  '54000', null, '21번째 대기 요청은 거부된다');
select lives_ok($$ insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status)
  select product_id, version_id, provider_id, (select id from public.profiles where nickname = 'limCust2'), event_day + 100, product_title, 'requested' from public.product_reservations limit 1 $$,
  '다른 고객은 영향 없다');
update public.product_reservations set status = 'declined' where id = (select id from public.product_reservations where customer_id = :'c' order by event_day limit 1);
select lives_ok($$ insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status)
  select product_id, version_id, provider_id, customer_id, event_day + 100, product_title, 'requested' from public.product_reservations where status = 'declined' limit 1 $$,
  '대기 요청이 줄면 다시 요청할 수 있다');

select * from finish();
rollback;
