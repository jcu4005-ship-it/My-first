-- 활동 중지된 메이트는 예약을 확정할 수 없다 (예약 보호 트리거)
-- 대상 테이블: public.product_reservations (기본 규칙은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(4);

select pg_temp.create_member('sa@test.local', 'susProv') as a \gset
select pg_temp.create_member('sc@test.local', 'susCust') as c \gset
select pg_temp.create_member('se@test.local', 'susAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '정지 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '정지 상품', 'requested'),
 (:'pa', :'va', :'a', :'c', :'today'::date + 11, '정지 상품', 'requested');
select id::text as r1 from public.product_reservations where event_day = :'today'::date + 10 \gset
select id::text as r2 from public.product_reservations where event_day = :'today'::date + 11 \gset

select lives_ok(format($$ update public.product_reservations set status = 'declined' where id = %L $$, :'r2'), '정상 메이트는 거절할 수 있다');
update public.provider_profiles set status = 'suspended' where user_id = :'a';
select throws_ok(format($$ update public.product_reservations set status = 'accepted' where id = %L $$, :'r1'), '22023', '활동이 중지된 메이트는 예약을 확정할 수 없어요', '중지된 메이트는 확정할 수 없다');
select lives_ok(format($$ update public.product_reservations set status = 'declined' where id = %L $$, :'r1'), '중지된 메이트의 요청도 거절/정리는 할 수 있다');
update public.provider_profiles set status = 'approved' where user_id = :'a';
select is((select status from public.product_reservations where id = :'r1'::uuid), 'declined', '이미 거절된 요청의 상태가 유지된다');

select * from finish();
rollback;
