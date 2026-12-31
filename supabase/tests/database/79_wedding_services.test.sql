-- 웨딩 직군 구성(D-056): 새 직군, 웨딩에서만 쓰는 이름, 웨딩홀 상품의 항목별 조건
-- 대상: public.product_version_hall_terms, public.event_services.label
begin;
\ir _helpers.psql
select plan(29);
select pg_temp.create_member('hall1@test.local', 'hallOwner') as h \gset
select pg_temp.create_member('hall2@test.local', 'hallOther') as o \gset
select pg_temp.create_member('hall3@test.local', 'hallAdmin') as a \gset
insert into public.provider_profiles (user_id, category_slug, display_name, slug) values (:'h', 'wedding_hall', '시험 웨딩홀', 'hall-h'), (:'o', 'emcee', '시험 사회자', 'hall-o');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'h', 'individual', '1000000009', '시험홀', '대표', '서울특별시 강남구 1', '서울', '서비스업', :'h' || '/biz.pdf', :'a'), (:'o', 'individual', '1000000014', '시험사회', '대표', '서울특별시 강남구 1', '서울', '서비스업', :'o' || '/biz.pdf', :'a');
insert into public.products (provider_id, category_slug) values (:'h', 'wedding_hall') returning id as p, slug as s \gset
insert into public.products (provider_id, category_slug) values (:'o', 'emcee') returning id as p2 \gset
insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
values (:'p', 1, '시험 웨딩홀', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 3000000, '행사 7일 전까지 취소 가능') returning id as v \gset
insert into public.product_versions (product_id, version_no, title, event_type_slug) values (:'p2', 1, '시험 사회', 'wedding') returning id as v2 \gset
select set_config('t.v', :'v', false), set_config('t.v2', :'v2', false), set_config('t.p', :'p', false);

-- 1. 직군과 이름
select is((select status || '/' || parent_slug from public.provider_categories where slug = 'wedding_car'), 'open/equipment', '하객 버스·웨딩카 직군이 열려 있다');
select is((private.event_service_slugs('wedding'))[1:12], array['wedding_hall', 'planner', 'wedding_dress', 'makeup', 'photographer', 'videographer', 'emcee', 'singer', 'florist', 'wedding_car', 'return_gift', 'catering'], '웨딩 직군이 정한 순서다');
select pg_temp.login_anon();
select is(public.public_category_tree() -> 'event_labels' -> 'wedding', '{"florist": "부케·꽃", "catering": "피로연·출장 뷔페"}'::jsonb, '웨딩에서 부르는 이름이 내려온다');
select ok(not (public.public_category_tree() -> 'event_labels' ? 'corporate'), '다른 행사의 이름은 그대로다');
select throws_ok($$ select * from public.product_version_hall_terms $$, '42501', null, '비로그인은 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[]') $$, current_setting('t.v')), '42501', null, '비로그인은 저장할 수 없다');
select pg_temp.logout();
select is((select name from public.provider_categories where slug = 'florist'), '꽃·장식', '직군의 원래 이름은 바뀌지 않는다');

-- 2. 저장
select pg_temp.login_as(:'o');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[]') $$, current_setting('t.v')), 'P0002', null, '남의 상품은 고칠 수 없다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"included"}]') $$, current_setting('t.v2')), '22023', null, '웨딩홀이 아닌 상품에는 적을 수 없다');
select lives_ok(format($$ select public.provider_save_hall_terms(%L, '[]') $$, current_setting('t.v2')), '비우는 것은 어느 상품이나 된다');
select throws_ok($$ insert into public.product_version_hall_terms values (current_setting('t.v2')::uuid, 'meal', 'included', null) $$, '42501', null, '표에 직접 쓸 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'h');
select lives_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"included"},{"item":"photo","policy":"partner_only"},{"item":"emcee","policy":"outside_ok","extra_price":200000},{"item":"flower","policy":"extra","extra_price":500000}]') $$, current_setting('t.v')), '네 가지 조건을 저장한다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"extra"}]') $$, current_setting('t.v')), '22023', null, '추가 비용은 금액이 꼭 있어야 한다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"included","extra_price":1000}]') $$, current_setting('t.v')), '22023', null, '포함에는 금액을 적을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"outside_ok","extra_price":-1}]') $$, current_setting('t.v')), '22023', null, '음수 금액은 안 된다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"outside_ok","extra_price":"많이"}]') $$, current_setting('t.v')), '22023', null, '숫자가 아닌 금액은 안 된다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"parking","policy":"included"}]') $$, current_setting('t.v')), '22023', null, '없는 항목은 안 된다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"free"}]') $$, current_setting('t.v')), '22023', null, '없는 조건은 안 된다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[{"item":"meal","policy":"included"},{"item":"meal","policy":"partner_only"}]') $$, current_setting('t.v')), '22023', null, '같은 항목을 두 번 적을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '{}') $$, current_setting('t.v')), '22023', null, '목록이 아니면 안 된다');
select is(jsonb_array_length(public.my_product_version(current_setting('t.v')::uuid) -> 'hall_terms'), 4, '잘못된 저장은 앞서 적은 내용을 지우지 않는다');
select pg_temp.logout();

-- 3. 심사 뒤에는 잠기고, 공개되고, 수정본에 이어진다
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'v';
select pg_temp.login_as(:'h');
select throws_ok(format($$ select public.provider_save_hall_terms(%L, '[]') $$, current_setting('t.v')), '22023', null, '심사 중에는 바꿀 수 없다');
select pg_temp.logout();
select throws_ok($$ delete from public.product_version_hall_terms $$, '22023', null, '심사 중인 조건은 표에서도 지울 수 없다');
update public.product_versions set status = 'approved', reviewed_at = now() where id = :'v';
update public.products set published_version_id = :'v' where id = :'p';
select pg_temp.login_anon();
select is(jsonb_array_length(public.public_get_product(:'s') -> 'hall_terms'), 4, '고객이 조건을 볼 수 있다');
select ok(public.public_get_product(:'s') -> 'hall_terms' @> '[{"item":"emcee","policy":"outside_ok","extra_price":200000}]', '외부 업체 가능에 적은 금액도 보인다');
select pg_temp.logout();
select pg_temp.login_as(:'h');
select set_config('t.r', public.provider_start_product_revision(current_setting('t.p')::uuid)::text, false);
select is(public.my_product_version(current_setting('t.r')::uuid) -> 'hall_terms', public.my_product_version(current_setting('t.v')::uuid) -> 'hall_terms', '수정본에 조건이 그대로 복사된다');
select lives_ok($$ select public.provider_save_hall_terms(current_setting('t.r')::uuid, '[]') $$, '수정본에서는 고칠 수 있다');
select is(jsonb_array_length(public.my_product_version(current_setting('t.v')::uuid) -> 'hall_terms'), 4, '수정본을 고쳐도 공개 중인 조건은 그대로다');
select is((select count(*)::int from jsonb_array_elements(public.my_product_version(current_setting('t.r')::uuid) -> 'hall_terms')), 0, '수정본의 조건만 비었다');
select * from finish();
rollback;
