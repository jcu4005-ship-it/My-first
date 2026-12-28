-- 특정 날짜에 열린 공개 상품 목록: 열린 날짜만, 공개 조건 유지, 지난 날짜 제외
-- 대상 함수: public.public_list_products_open_on (표 접근은 42·43번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(6);

select pg_temp.create_member('pa46@test.local', 'openA') as a \gset
select pg_temp.create_member('pe46@test.local', 'openAdm') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as p1, slug as s1 from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'p1', 1, '열린날 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
update public.product_versions set status = 'submitted', submitted_at = now() where product_id = :'p1';
update public.product_versions set status = 'approved', reviewed_at = now() where product_id = :'p1';
update public.products set published_version_id = (select id from public.product_versions where product_id = :'p1') where id = :'p1';
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_availability (product_id, day, state) values (:'p1', :'today'::date + 10, 'open'), (:'p1', :'today'::date + 11, 'closed');

select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products_open_on(:'today'::date + 10)), 1, '열린 날짜에는 상품이 나온다 (비로그인도 가능)');
select is((select count(*)::int from public.public_list_products_open_on(:'today'::date + 11)), 0, '닫힌 날짜에는 나오지 않는다');
select is((select count(*)::int from public.public_list_products_open_on(:'today'::date + 12)), 0, '표시하지 않은 날짜에는 나오지 않는다');
select is((select count(*)::int from public.public_list_products_open_on(:'today'::date + 10, 'singer')), 0, '분야가 다르면 나오지 않는다');
select pg_temp.logout();
update public.products set status = 'suspended' where id = :'p1'::uuid;
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products_open_on(:'today'::date + 10)), 0, '판매 중지된 상품은 나오지 않는다');
select pg_temp.logout();
select is((select count(*)::int from public.public_list_products_open_on(null)), 0, '날짜가 없으면 빈 목록이다');

select * from finish();
rollback;
