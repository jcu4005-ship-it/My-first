-- 메이트 목록(분야별): 입점 확인된 사업자만, 분야 필터, 비공개 정보 미포함
-- 대상 함수: public.public_list_providers
begin;
\ir _helpers.psql
select plan(13);

select pg_temp.create_member('lpa@test.local', 'lstProv') as a \gset
select pg_temp.create_member('lpb@test.local', 'lstProv2') as b \gset
select pg_temp.create_member('lpc@test.local', 'lstProv3') as c \gset
select pg_temp.create_member('lpe@test.local', 'lstAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name, headline, slug) values
  (:'a', 'emcee', '박사회', '따뜻한 진행', 'lst-a'), (:'b', 'emcee', '미확인', '', 'lst-b'), (:'c', 'photo_video', '김촬영', '자연스러운 사진', 'lst-c');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by) values
  (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a'::text || '/biz.pdf', :'e'),
  (:'c', 'individual', '1000000017', '김촬영', '김촬영', '서울특별시 강남구 2', '서울', '서비스업', :'c'::text || '/biz.pdf', :'e');
insert into public.provider_portfolio_items (provider_id, kind, url, title) values (:'a', 'photo', 'https://example.com/a.jpg', '대표 사진');

select is(jsonb_array_length(public.public_list_providers()), 2, '승인된 메이트는 상품이 없어도 목록에 나온다 (D-083)');
select ok(not (public.public_list_providers('emcee') -> 0 ->> 'has_product')::boolean, '상품이 없다고 알려 준다');
select ok(public.public_get_provider('lst-a') is not null, '상품이 없어도 소개 주소는 열린다');
-- 상품은 먼저 입점한 박사회만 올린 것으로 시작해 순서를 본다
insert into public.products (provider_id, category_slug) values (:'a', 'emcee'), (:'c', 'photo_video'), (:'b', 'emcee');
insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, inclusions, service_duration, cancellation_policy)
  select id, 1, '시험 상품', '시험 상품 요약', '시험을 위한 상품 설명입니다. 실제로 팔지 않습니다.', 'wedding', '{서울}', 300000, '{진행}', '2시간', '7일 전까지 무료 취소' from public.products where provider_id in (:'a', :'b', :'c');
update public.product_versions set status = 'submitted', submitted_at = now() where product_id in (select id from public.products where provider_id in (:'a', :'b', :'c'));
update public.product_versions set status = 'approved', reviewed_at = now() where product_id in (select id from public.products where provider_id in (:'a', :'b', :'c'));
update public.products p set published_version_id = v.id from public.product_versions v where v.product_id = p.id and p.provider_id in (:'a', :'b', :'c');
update public.products set status = 'archived' where provider_id = :'c';
select is((select string_agg(x ->> 'name' || (x ->> 'has_product'), ',' order by n) from jsonb_array_elements(public.public_list_providers()) with ordinality e(x, n)), '박사회true,김촬영false', '예약할 상품이 있는 메이트가 먼저 나온다');
update public.products set status = 'active' where provider_id = :'c';
select pg_temp.login_anon();
select is(jsonb_array_length(public.public_list_providers()), 2, '비로그인도 입점 확인된 메이트 목록을 본다');
select is(jsonb_array_length(public.public_list_providers('emcee')), 1, '분야로 거른다');
select is(public.public_list_providers('emcee') -> 0 ->> 'name', '박사회', '확인 전 메이트는 목록에 없다');
select is(public.public_list_providers('emcee') -> 0 ->> 'cover', 'https://example.com/a.jpg', '첫 사진이 대표 사진으로 나온다');
select is(jsonb_array_length(public.public_list_providers('photo_video')), 1, '다른 분야도 따로 나온다');
select ok(public.public_list_providers('emcee') -> 0 ? 'joined_at', '입점 시각이 함께 나온다 (새로 입점한 메이트, D-080)');
select is(public.public_list_providers('bad slug;'), '[]'::jsonb, '허용되지 않는 분야 형식은 빈 목록');
select ok(not (public.public_list_providers()::text ~ '1000000009|biz\.pdf|legal_name|business_number'), '사업자번호·서류 경로는 포함되지 않는다');
select is(jsonb_array_length(public.public_list_providers(null, null, 1, 0)), 1, '개수 제한이 적용된다');
select pg_temp.logout();

select * from finish();
rollback;
