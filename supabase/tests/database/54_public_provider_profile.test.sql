-- 사업자 공개 프로필: 입점 확인된 사업자만, 비공개 정보 미포함, 공개 상품만 노출
-- 대상 함수: public.public_get_provider (표 접근은 42번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(9);

select pg_temp.create_member('pa@test.local', 'pubProv') as a \gset
select pg_temp.create_member('pb@test.local', 'pubProv2') as b \gset
select pg_temp.create_member('pe@test.local', 'pubAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name, headline, slug) values (:'a', 'emcee', '박사회', '따뜻한 진행', 'pub-a'), (:'b', 'emcee', '미확인', '', 'pub-b');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug, slug) values (:'a', 'emcee', 'pub-prod-1'), (:'a', 'emcee', 'pub-prod-2');
select id::text as p1 from public.products where slug = 'pub-prod-1' \gset
select id::text as p2 from public.products where slug = 'pub-prod-2' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy) values
 (:'p1', 1, '공개 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능'),
 (:'p2', 1, '심사 전 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as v1 from public.product_versions where product_id = :'p1' \gset
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'v1'::uuid;
update public.product_versions set status = 'approved', reviewed_at = now() where id = :'v1'::uuid;
update public.products set published_version_id = :'v1'::uuid where id = :'p1'::uuid;
insert into public.provider_portfolio_items (provider_id, kind, url, title) values (:'a', 'case', 'https://example.com/a', '사례');

select pg_temp.login_anon();
select is(public.public_get_provider('pub-a') ->> 'name', '박사회', '비로그인도 입점 확인된 메이트 프로필을 본다');
select is(jsonb_array_length(public.public_get_provider('pub-a') -> 'products'), 1, '공개된 상품만 목록에 나온다');
select is(public.public_get_provider('pub-a') -> 'products' -> 0 ->> 'title', '공개 상품', '심사 전 상품은 숨겨진다');
select is(jsonb_array_length(public.public_get_provider('pub-a') -> 'portfolio'), 1, '포트폴리오가 보인다');
select is(public.public_get_provider('pub-b'), null, '입점 확인 전 메이트는 보이지 않는다');
select is(public.public_get_provider('없는-주소'), null, '없는 주소는 null');
select is(public.public_get_provider('a b; drop'), null, '허용되지 않는 형식은 null');
select ok(not (public.public_get_provider('pub-a')::text ~ '1000000009|biz\.pdf|legal_name|business_number'), '사업자번호·서류 경로는 포함되지 않는다');
select is((public.public_get_provider('pub-a') -> 'trust' ->> 'completed')::int, 0, '신뢰 지표가 포함된다');
select pg_temp.logout();

select * from finish();
rollback;
