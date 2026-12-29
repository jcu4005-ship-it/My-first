-- 관심 상품: 로그인 회원만, 공개 상품만 저장, 본인 목록만, 토글
-- 대상 테이블: public.product_favorites
begin;
\ir _helpers.psql
select plan(11);

select pg_temp.create_member('fa@test.local', 'favProv') as a \gset
select pg_temp.create_member('fc@test.local', 'favCust') as c \gset
select pg_temp.create_member('fd@test.local', 'favOther') as d \gset
select pg_temp.create_member('fe@test.local', 'favAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug, slug) values (:'a', 'emcee', 'fav-pub'), (:'a', 'emcee', 'fav-draft');
select id::text as p1 from public.products where slug = 'fav-pub' \gset
select id::text as p2 from public.products where slug = 'fav-draft' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy) values
 (:'p1', 1, '공개 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능'),
 (:'p2', 1, '비공개 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as v1 from public.product_versions where product_id = :'p1' \gset
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'v1'::uuid;
update public.product_versions set status = 'approved', reviewed_at = now() where id = :'v1'::uuid;
update public.products set published_version_id = :'v1'::uuid where id = :'p1'::uuid;

select pg_temp.login_anon();
select throws_ok($$ select * from public.product_favorites $$, '42501', null, '비로그인은 표를 읽을 수 없다');
select throws_ok($$ select public.toggle_product_favorite('fav-pub') $$, '42501', null, '비로그인은 저장할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is(public.toggle_product_favorite('fav-pub'), true, '공개 상품을 저장한다');
select is(public.is_product_favorite('fav-pub'), true, '저장 여부가 보인다');
select is((select count(*)::int from public.my_favorite_products()), 1, '내 목록에 나온다');
select throws_ok($$ select public.toggle_product_favorite('fav-draft') $$, 'P0002', null, '비공개 상품은 저장할 수 없다');
select throws_ok($$ select public.toggle_product_favorite('nope') $$, 'P0002', null, '없는 상품은 저장할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select is((select count(*)::int from public.my_favorite_products()), 0, '다른 회원의 목록에는 보이지 않는다');
select is(public.is_product_favorite('fav-pub'), false, '다른 회원에게는 저장 안 됨으로 보인다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is(public.toggle_product_favorite('fav-pub'), false, '다시 누르면 해제된다');
select is((select count(*)::int from public.my_favorite_products()), 0, '해제 후 목록이 비어 있다');
select pg_temp.logout();

select * from finish();
rollback;
