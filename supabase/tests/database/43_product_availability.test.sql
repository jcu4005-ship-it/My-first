-- 상품 가용일: 직접 접근 차단, 본인 상품만 변경, 날짜 범위 검증, 공개 상품의 열린 날짜만 고객에게 노출
-- 대상 테이블: public.product_availability
begin;
\ir _helpers.psql
select plan(19);

select pg_temp.create_member('qa@test.local', 'availA') as a \gset
select pg_temp.create_member('qb@test.local', 'availB') as b \gset
select pg_temp.create_member('qd@test.local', 'availAdmin') as d \gset
select pg_temp.grant_role_direct(:'d', 'admin');

create or replace function pg_temp.make_provider(p_user uuid, p_cat text, p_name text, p_number text, p_admin uuid)
returns void language sql as $$
  insert into public.provider_profiles (user_id, category_slug, display_name) values (p_user, p_cat, p_name);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name,
                                        business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', p_number, p_name, p_name, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_admin);
$$;
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'d');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'d');

-- 상품 A(공개), 상품 B(비공개)를 DB에서 직접 만든다 (등록·심사 흐름은 42번 시험에서 검증)
insert into public.products (provider_id, category_slug) values (:'a', 'emcee'), (:'b', 'singer');
select p.id::text as pa, p.slug as sa from public.products p where p.provider_id = :'a' \gset
select p.id::text as pb from public.products p where p.provider_id = :'b' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '공개 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
update public.product_versions set status = 'submitted', submitted_at = now() where product_id = :'pa';
update public.product_versions set status = 'approved', reviewed_at = now() where product_id = :'pa';
update public.products set published_version_id = (select id from public.product_versions where product_id = :'pa') where id = :'pa';
select (now() at time zone 'Asia/Seoul')::date as today \gset

-- 1. 직접 접근 차단 -------------------------------------------------------------------
select pg_temp.login_anon();
select throws_ok($$ select * from public.product_availability $$, '42501', null, '비로그인은 가용일 표를 직접 읽을 수 없다');
select throws_ok($$ select public.provider_set_product_days(gen_random_uuid(), array[current_date], 'open') $$, '42501', null, '비로그인은 날짜를 바꿀 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select throws_ok($$ select * from public.product_availability $$, '42501', null, '로그인 회원도 가용일 표를 직접 읽을 수 없다');
select throws_ok($$ insert into public.product_availability (product_id, day, state) values (gen_random_uuid(), current_date, 'open') $$, '42501', null, '로그인 회원도 가용일 표에 직접 쓸 수 없다');

-- 2. 본인 상품만 바꿀 수 있다 ---------------------------------------------------------------
select throws_ok(format($$ select public.provider_set_product_days(%L, array[%L::date], 'open') $$, :'pa', :'today'::date + 5),
  'P0002', null, '다른 메이트의 상품 날짜는 바꿀 수 없다');
select is((select count(*)::int from public.my_product_days(:'pa'::uuid)), 0, '다른 사업자 상품의 날짜는 보이지 않는다');
select pg_temp.logout();

-- 3. 사업자: 열기·닫기·지우기와 검증 ---------------------------------------------------------
select pg_temp.login_as(:'a');
select is(public.provider_set_product_days(:'pa'::uuid, array[:'today'::date + 3, :'today'::date + 4, :'today'::date + 4, :'today'::date + 5], 'open'), 3, '같은 날짜가 겹쳐도 한 번만 열린다');
select is((select count(*)::int from public.my_product_days(:'pa'::uuid) where state = 'open'), 3, '열린 날짜 3개가 보인다');
select public.provider_set_product_days(:'pa'::uuid, array[:'today'::date + 4], 'closed');
select is((select state from public.my_product_days(:'pa'::uuid) where day = :'today'::date + 4), 'closed', '열린 날짜를 닫을 수 있다');
select is(public.provider_set_product_days(:'pa'::uuid, array[:'today'::date + 5], 'clear'), 1, '표시를 지울 수 있다');
select is((select count(*)::int from public.my_product_days(:'pa'::uuid)), 2, '지운 날짜는 목록에서 사라진다');
select throws_ok(format($$ select public.provider_set_product_days(%L, array[%L::date], 'open') $$, :'pa', :'today'::date - 1),
  '22023', '오늘부터 1년 안의 날짜만 정할 수 있어요', '지난 날짜는 정할 수 없다');
select throws_ok(format($$ select public.provider_set_product_days(%L, array[%L::date], 'open') $$, :'pa', :'today'::date + 400),
  '22023', '오늘부터 1년 안의 날짜만 정할 수 있어요', '1년이 넘는 날짜는 정할 수 없다');
select throws_ok(format($$ select public.provider_set_product_days(%L, '{}'::date[], 'open') $$, :'pa'),
  '22023', '날짜를 하나 이상 골라 주세요', '날짜 없이는 바꿀 수 없다');
select throws_ok(format($$ select public.provider_set_product_days(%L, (select array_agg(%L::date + g) from generate_series(1, 63) g), 'open') $$, :'pa', :'today'::date),
  '22023', '한 번에 최대 62일까지 바꿀 수 있어요', '한 번에 62일을 넘길 수 없다');
select throws_ok(format($$ select public.provider_set_product_days(%L, array[%L::date], 'maybe') $$, :'pa', :'today'::date + 5),
  '22023', null, '알 수 없는 상태는 거부한다');
select pg_temp.logout();

-- 4. 고객: 공개 상품의 열린 날짜만 보인다 ---------------------------------------------------------
select pg_temp.login_anon();
select is((select array_agg(day order by day) from public.public_product_open_days(:'sa')), array[:'today'::date + 3], '고객에게는 열린 날짜만 보인다 (닫힌·지운 날짜 제외)');
select pg_temp.logout();
update public.products set status = 'suspended' where id = :'pa'::uuid; -- 판매 중지 (심사 함수 흐름은 42번 시험에서 검증)
select pg_temp.login_anon();
select is((select count(*)::int from public.public_product_open_days(:'sa')), 0, '판매 중지된 상품의 날짜는 고객에게 보이지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_set_product_days(%L, array[%L::date], 'open') $$, :'pa', :'today'::date + 7),
  '22023', null, '판매 중지된 상품의 날짜는 사업자도 바꿀 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
