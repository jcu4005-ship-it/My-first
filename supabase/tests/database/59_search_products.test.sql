-- 상품 검색: 공개 상품만, 상품명/소개/사업자명 검색, 와일드카드 문자는 글자로 취급
-- 대상 함수: public.public_search_products (표 접근은 42번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(8);

select pg_temp.create_member('sa@test.local', 'srchProv') as a \gset
select pg_temp.create_member('se@test.local', 'srchAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '김하늘사회');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '김하늘', '김하늘', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e');
insert into public.products (provider_id, category_slug, slug) values (:'a', 'emcee', 's-1'), (:'a', 'emcee', 's-2'), (:'a', 'emcee', 's-3');
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
select id, 1, case slug when 's-1' then '봄 야외 웨딩 사회' when 's-2' then '100% 맞춤 진행' else '심사 전 상품' end,
       case slug when 's-1' then '따뜻한 진행입니다' else '한 줄 소개입니다' end,
       '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능' from public.products where provider_id = :'a';
update public.product_versions set status = 'submitted', submitted_at = now() where product_id in (select id from public.products where slug in ('s-1', 's-2'));
update public.product_versions set status = 'approved', reviewed_at = now() where product_id in (select id from public.products where slug in ('s-1', 's-2'));
update public.products p set published_version_id = (select id from public.product_versions where product_id = p.id) where slug in ('s-1', 's-2');

select pg_temp.login_anon();
select is((select count(*)::int from public.public_search_products(null)), 2, '검색어 없이 공개 상품만 나온다');
select is((select slug from public.public_search_products('야외')), 's-1', '상품명으로 찾는다');
select is((select slug from public.public_search_products('따뜻')), 's-1', '한 줄 소개로 찾는다');
select is((select count(*)::int from public.public_search_products('하늘')), 2, '메이트 이름으로 찾는다');
select is((select count(*)::int from public.public_search_products('심사 전')), 0, '비공개 상품은 검색되지 않는다');
select is((select slug from public.public_search_products('100%')), 's-2', '% 문자는 글자로 취급한다');
select is((select count(*)::int from public.public_search_products('%')), 1, '% 한 글자는 와일드카드가 아니다');
select is((select count(*)::int from public.public_search_products('   ')), 2, '공백만 있으면 전체 목록');
select pg_temp.logout();

select * from finish();
rollback;
