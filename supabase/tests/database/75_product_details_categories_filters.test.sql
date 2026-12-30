-- 상품 소요 시간·상담 유형, 검색 필터(가격·날짜·평점), 관리자 분야 관리
-- 대상 테이블: public.provider_categories, public.product_versions
begin;
\ir _helpers.psql
select plan(16);

create or replace function pg_temp.make_provider(p_user uuid, p_cat text, p_name text, p_number text, p_admin uuid, p_slug text, p_styles text[] default '{}')
returns void language sql as $$
  insert into public.provider_profiles (user_id, category_slug, display_name, slug, style_tags) values (p_user, p_cat, p_name, p_slug, p_styles);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name,
                                        business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', p_number, p_name, p_name, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_admin);
$$;
-- 공개 상품 + 10~20일 뒤 열린 날짜. 옵션 '연장' 5만 원
create or replace function pg_temp.publish(p_provider uuid, p_cat text, p_title text, p_price integer, p_region text default '서울')
returns text language plpgsql as $$
declare v_p uuid; v_v uuid; v_slug text;
begin
  insert into public.products (provider_id, category_slug) values (p_provider, p_cat) returning id, slug into v_p, v_slug;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
  values (v_p, 1, p_title, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', array[p_region], p_price, '행사 7일 전까지 취소 가능') returning id into v_v;
  insert into public.product_version_options (version_id, position, name, extra_price) values (v_v, 0, '연장', 50000);
  update public.product_versions set status = 'submitted', submitted_at = now() where id = v_v;
  update public.product_versions set status = 'approved', reviewed_at = now() where id = v_v;
  update public.products set published_version_id = v_v where id = v_p;
  insert into public.product_availability (product_id, day, state)
  select v_p, ((now() at time zone 'Asia/Seoul')::date) + g, 'open' from generate_series(10, 20) g;
  return v_slug;
end;
$$;
select pg_temp.create_member('xa@test.local', 'xxProvA') as a \gset
select pg_temp.create_member('xb@test.local', 'xxProvB') as b \gset
select pg_temp.create_member('xc@test.local', 'xxCustC') as c \gset
select pg_temp.create_member('xd@test.local', 'xxCustD') as d \gset
select pg_temp.create_member('xe@test.local', 'xxAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e', 'x-a', '{감성적인}');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e', 'x-b');
select pg_temp.publish(:'a', 'emcee', '사회 상품', 300000) as sa \gset
select pg_temp.publish(:'b', 'singer', '축가 상품', 500000) as sb \gset
select (now() at time zone 'Asia/Seoul')::date + 10 as day \gset


select pg_temp.login_anon();
select is((select count(*)::int from public.public_search_products(p_min_price => 400000)), 1, '최소 가격으로 거른다');
select is((select count(*)::int from public.public_search_products(p_max_price => 400000)), 1, '최대 가격으로 거른다');
select is((select count(*)::int from public.public_search_products(p_day => :'day'::date)), 2, '예약 가능한 날짜로 거른다');
select is((select count(*)::int from public.public_search_products(p_day => :'day'::date + 30)), 0, '닫힌 날짜면 없다');
select is((select count(*)::int from public.public_search_products(p_min_rating => 4)), 0, '후기가 없으면 평점 필터에 걸리지 않는다');
select is((select count(*)::int from public.public_search_products(p_sort => 'popular')), 2, '인기순 정렬이 동작한다');
select throws_ok($$ select public.admin_save_category('test_cat', '시험 분야', '', 1, true) $$, '42501', null, '비로그인은 분야를 만들 수 없다');
select pg_temp.logout();
select id::text as pid from public.products where slug = :'sa' \gset
select pg_temp.login_as(:'a');
select set_config('t.v', public.provider_start_product_revision(:'pid')::text, false);
select lives_ok(format($$ select public.provider_save_product_version(%L, '상담 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 50000, '', '{}', '행사 7일 전까지 취소 가능', '[]', '[]', '60분', 'consult') $$, current_setting('t.v')), '소요 시간과 상담 유형을 저장한다');
select is(public.my_product_version(current_setting('t.v')::uuid) ->> 'price_type', 'consult', '상담 상품으로 저장된다');
select is(public.my_product_version(current_setting('t.v')::uuid) ->> 'service_duration', '60분', '소요 시간이 저장된다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '', '', '', null, '{}', null, '', '{}', '', '[]', '[]', '', 'auction') $$, current_setting('t.v')), '22023', null, '없는 상품 유형은 거부한다');
select throws_ok($$ select public.admin_save_category('test_cat', '시험 분야', '', 1, true) $$, '42501', null, '메이트는 분야를 만들 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select lives_ok($$ select public.admin_save_category('test_cat', '시험 분야', '설명', 1, true) $$, '관리자가 분야를 추가한다');
select throws_ok($$ select public.admin_save_category('Bad-1', '시험 분야', '', 1, true) $$, '22023', null, '잘못된 주소 이름은 거부한다');
select lives_ok($$ select public.admin_save_category('test_cat', '바꾼 이름', '설명', 1, false) $$, '이름을 바꾸고 끈다');
select is((select name from public.admin_list_categories() where slug = 'test_cat' and not is_active), '바꾼 이름', '바뀐 내용이 보인다');
select pg_temp.logout();

select * from finish();
rollback;
