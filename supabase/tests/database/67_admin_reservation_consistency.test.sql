-- 예약 일관성 점검: 정상이면 0건, 어긋나면 종류별로 보이고 관리자만 호출 가능
-- 대상 테이블: public.product_reservations, public.product_availability
begin;
\ir _helpers.psql
select plan(5);

select pg_temp.create_member('ca7@test.local', 'csProv') as a \gset
select pg_temp.create_member('cc7@test.local', 'csCust') as c \gset
select pg_temp.create_member('ce7@test.local', 'csAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '점검 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', :'today'::date + 5, '점검 상품', 'accepted', now());
insert into public.product_availability (product_id, day, state) values (:'pa', :'today'::date + 5, 'closed');

select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.admin_reservation_consistency() $$, '42501', null, '일반 회원은 호출할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select is((select count(*)::int from public.admin_reservation_consistency()), 0, '정상이면 불일치가 없다');
select pg_temp.logout();
update public.product_availability set state = 'open' where product_id = :'pa'::uuid;
select pg_temp.login_as(:'e', 'aal2');
select is((select kind from public.admin_reservation_consistency()), 'accepted_day_open', '확정인데 날짜가 열려 있으면 잡힌다');
select pg_temp.logout();
delete from public.product_availability where product_id = :'pa'::uuid;
select pg_temp.login_as(:'e', 'aal2');
select is((select kind from public.admin_reservation_consistency()), 'accepted_day_missing', '일정 행이 없으면 잡힌다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok($$ select * from public.admin_reservation_consistency() $$, '42501', null, '사업자도 호출할 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
