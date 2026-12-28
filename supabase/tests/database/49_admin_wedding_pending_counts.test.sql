-- 운영 대시보드 건수: 관리자(2단계 인증)만 호출 가능, 건수가 실제 대기 건과 일치
-- 대상 함수: public.admin_wedding_pending_counts (표 접근은 42·48번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(6);

select pg_temp.create_member('ya@test.local', 'cntProv') as a \gset
select pg_temp.create_member('yc@test.local', 'cntCust') as c \gset
select pg_temp.create_member('ye@test.local', 'cntAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '건수 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset

select pg_temp.login_anon();
select throws_ok($$ select * from public.admin_wedding_pending_counts() $$, '42501', null, '비로그인은 운영 건수를 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.admin_wedding_pending_counts() $$, '42501', null, '일반 회원은 운영 건수를 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal1');
select throws_ok($$ select * from public.admin_wedding_pending_counts() $$, '42501', null, '2단계 인증 전에는 운영 건수를 볼 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'e', 'aal2');
select is((select products_pending from public.admin_wedding_pending_counts()), 0::bigint, '심사 요청 전에는 대기 상품이 0건이다');
select pg_temp.logout();
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'va'::uuid;
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', current_date - 1, '건수 상품', 'accepted', now());
insert into public.product_disputes (reservation_id, opened_by, opener_role, category, body)
select id, :'c', 'customer', 'quality', '진행이 약속과 달랐습니다 확인 부탁드려요' from public.product_reservations where customer_id = :'c';
select pg_temp.login_as(:'e', 'aal2');
select is((select products_pending from public.admin_wedding_pending_counts()), 1::bigint, '심사 요청한 상품이 대기 건수에 잡힌다');
select is((select disputes_pending from public.admin_wedding_pending_counts()), 1::bigint, '접수된 분쟁이 대기 건수에 잡힌다');
select pg_temp.logout();

select * from finish();
rollback;
