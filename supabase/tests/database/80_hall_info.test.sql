-- 웨딩홀 핵심 정보(D-057): 위치, 인원, 식대, 대관료, 예식 간격
-- 대상: public.product_version_hall_info
begin;
\ir _helpers.psql
select plan(24);
select pg_temp.create_member('info1@test.local', 'infoOwner') as h \gset
select pg_temp.create_member('info2@test.local', 'infoOther') as o \gset
select pg_temp.create_member('info3@test.local', 'infoAdmin') as a \gset
insert into public.provider_profiles (user_id, category_slug, display_name, slug) values (:'h', 'wedding_hall', '시험 웨딩홀', 'info-h'), (:'o', 'emcee', '시험 사회자', 'info-o');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'h', 'individual', '1000000009', '시험홀', '대표', '서울특별시 강남구 1', '서울', '서비스업', :'h' || '/biz.pdf', :'a'), (:'o', 'individual', '1000000014', '시험사회', '대표', '서울특별시 강남구 1', '서울', '서비스업', :'o' || '/biz.pdf', :'a');
insert into public.products (provider_id, category_slug) values (:'h', 'wedding_hall') returning id as p, slug as s \gset
insert into public.products (provider_id, category_slug) values (:'o', 'emcee') returning id as p2 \gset
insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
values (:'p', 1, '시험 웨딩홀', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 3000000, '행사 7일 전까지 취소 가능') returning id as v \gset
insert into public.product_versions (product_id, version_no, title, event_type_slug) values (:'p2', 1, '시험 사회', 'wedding') returning id as v2 \gset
select set_config('t.v', :'v', false), set_config('t.v2', :'v2', false), set_config('t.p', :'p', false);

-- 1. 저장 권한과 값
select pg_temp.login_anon();
select throws_ok($$ select * from public.product_version_hall_info $$, '42501', null, '비로그인은 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, null) $$, current_setting('t.v')), '42501', null, '비로그인은 저장할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'o');
select throws_ok(format($$ select public.provider_save_hall_info(%L, null) $$, current_setting('t.v')), 'P0002', null, '남의 상품은 고칠 수 없다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"seats":100}') $$, current_setting('t.v2')), '22023', null, '웨딩홀이 아닌 상품에는 적을 수 없다');
select throws_ok($$ insert into public.product_version_hall_info (version_id) values (current_setting('t.v2')::uuid) $$, '42501', null, '표에 직접 쓸 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'h');
select lives_ok(format($$ select public.provider_save_hall_info(%L, '{"region":"서울","district":"구로구","seats":220,"max_guests":500,"min_guarantee":200,"meal_type":"buffet","meal_price":70000,"rental_price":0,"interval_min":120}') $$, current_setting('t.v')), '모든 칸을 저장한다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"region":"달나라"}') $$, current_setting('t.v')), '22023', null, '없는 시·도는 안 된다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"district":"구로구"}') $$, current_setting('t.v')), '22023', null, '시·도 없이 구만 적을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"region":"서울","district":"구로구 123번지"}') $$, current_setting('t.v')), '22023', null, '자세한 주소는 구 칸에 적을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"seats":300,"max_guests":200}') $$, current_setting('t.v')), '22023', null, '좌석이 최대 인원보다 많을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"min_guarantee":300,"max_guests":200}') $$, current_setting('t.v')), '22023', null, '보증 인원이 최대 인원보다 많을 수 없다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"meal_price":-1}') $$, current_setting('t.v')), '22023', null, '음수 금액은 안 된다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"rental_price":"많이"}') $$, current_setting('t.v')), '22023', null, '숫자가 아닌 금액은 안 된다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '{"meal_type":"lunchbox"}') $$, current_setting('t.v')), '22023', null, '없는 식사 종류는 안 된다');
select throws_ok(format($$ select public.provider_save_hall_info(%L, '[]') $$, current_setting('t.v')), '22023', null, '목록 형식은 안 된다');
select is(public.my_product_version(current_setting('t.v')::uuid) -> 'hall_info' ->> 'seats', '220', '잘못된 저장은 앞서 적은 내용을 지우지 않는다');
select is((select count(*)::int from public.public_hall_locations(array[:'s'])), 0, '공개 전에는 위치가 나오지 않는다');
select pg_temp.logout();

-- 2. 심사 뒤에는 잠기고, 공개되고, 수정본에 이어진다
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'v';
select throws_ok($$ update public.product_version_hall_info set meal_price = 1 $$, '22023', null, '심사 중에는 바꿀 수 없다');
update public.product_versions set status = 'approved', reviewed_at = now() where id = :'v';
update public.products set published_version_id = :'v' where id = :'p';
select pg_temp.login_anon();
select is(public.public_get_product(:'s') -> 'hall_info' ->> 'district', '구로구', '고객이 정보를 볼 수 있다');
select ok(not (public.public_get_product(:'s') -> 'hall_info' ? 'version_id'), '내부 번호는 내보내지 않는다');
select is((select region || ' ' || district from public.public_hall_locations(array[:'s'])), '서울 구로구', '목록 카드에 적을 위치가 나온다');
select pg_temp.logout();
select pg_temp.login_as(:'h');
select set_config('t.r', public.provider_start_product_revision(current_setting('t.p')::uuid)::text, false);
select is(public.my_product_version(current_setting('t.r')::uuid) -> 'hall_info', public.my_product_version(current_setting('t.v')::uuid) -> 'hall_info', '수정본에 정보가 그대로 복사된다');
select lives_ok($$ select public.provider_save_hall_info(current_setting('t.r')::uuid, null) $$, '수정본에서는 비울 수 있다');
select is(public.my_product_version(current_setting('t.v')::uuid) -> 'hall_info' ->> 'seats', '220', '수정본을 고쳐도 공개 중인 정보는 그대로다');
select * from finish();
rollback;
