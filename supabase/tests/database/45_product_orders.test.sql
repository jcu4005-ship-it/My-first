-- 부모 주문·하위 요청·복수 사업자 패키지: 원자적 생성, 사업자별 처리, 부모 상태 계산(자동 조치 없음), 접근 제한, 변경 금지
-- 대상 테이블: public.product_orders, public.product_order_items
begin;
\ir _helpers.psql
select plan(30);

select pg_temp.create_member('oa@test.local', 'ordProvA') as a \gset
select pg_temp.create_member('ob@test.local', 'ordProvB') as b \gset
select pg_temp.create_member('oc@test.local', 'ordCustC') as c \gset
select pg_temp.create_member('od@test.local', 'ordCustD') as d \gset
select pg_temp.create_member('oe@test.local', 'ordAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');

create or replace function pg_temp.make_provider(p_user uuid, p_cat text, p_name text, p_number text, p_admin uuid)
returns void language sql as $$
  insert into public.provider_profiles (user_id, category_slug, display_name) values (p_user, p_cat, p_name);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name,
                                        business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', p_number, p_name, p_name, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_admin);
$$;
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e');

-- 두 메이트의 공개 상품 + 열린 날짜
create or replace function pg_temp.publish(p_provider uuid, p_cat text, p_title text)
returns text language plpgsql as $$
declare v_p uuid; v_v uuid; v_slug text;
begin
  insert into public.products (provider_id, category_slug) values (p_provider, p_cat) returning id, slug into v_p, v_slug;
  insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
  values (v_p, 1, p_title, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능') returning id into v_v;
  update public.product_versions set status = 'submitted', submitted_at = now() where id = v_v;
  update public.product_versions set status = 'approved', reviewed_at = now() where id = v_v;
  update public.products set published_version_id = v_v where id = v_p;
  insert into public.product_availability (product_id, day, state)
  select v_p, ((now() at time zone 'Asia/Seoul')::date) + g, 'open' from generate_series(10, 20) g;
  return v_slug;
end;
$$;
select pg_temp.publish(:'a', 'emcee', '사회 상품') as sa \gset
select pg_temp.publish(:'b', 'singer', '축가 상품') as sb \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset

-- 1. 접근 제한 ----------------------------------------------------------------------------------
select pg_temp.login_anon();
select throws_ok($$ select * from public.product_orders $$, '42501', null, '비로그인은 주문 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.product_order_items $$, '42501', null, '비로그인은 주문 항목 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.customer_request_order(jsonb_build_array(jsonb_build_object('slug', %L)), %L::date) $$, :'sa', :'today'::date + 10), '42501', null, '비로그인은 주문할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.product_orders $$, '42501', null, '로그인 회원도 주문 표를 직접 읽을 수 없다');
select throws_ok($$ insert into public.product_orders (customer_id, event_day) values (gen_random_uuid(), current_date) $$, '42501', null, '로그인 회원도 주문 표에 직접 쓸 수 없다');

-- 2. 입력 검증 ----------------------------------------------------------------------------------
select throws_ok(format($$ select public.customer_request_order('[]'::jsonb, %L::date) $$, :'today'::date + 10), '22023', '한 번에 1~5개 상품을 요청할 수 있어요', '빈 주문은 만들 수 없다');
select throws_ok(format($$ select public.customer_request_order(jsonb_build_array(jsonb_build_object('slug', %L), jsonb_build_object('slug', %L)), %L::date) $$, :'sa', :'sa', :'today'::date + 10), '22023', '같은 상품을 두 번 담을 수 없어요', '같은 상품을 두 번 담을 수 없다');
select throws_ok(format($$ select public.customer_request_order('{"slug":"x"}'::jsonb, %L::date) $$, :'today'::date + 10), '22023', null, '배열이 아니면 거부한다');
select throws_ok(format($$ select public.customer_request_order(jsonb_build_array(jsonb_build_object('slug', %L)), %L::date, repeat('가', 1001)) $$, :'sa', :'today'::date + 10), '22023', null, '요청 내용이 1000자를 넘으면 거부한다');
select throws_ok(format($$ select public.customer_request_order((select jsonb_agg(jsonb_build_object('slug', 's' || g)) from generate_series(1, 6) g), %L::date) $$, :'today'::date + 10), '22023', '한 번에 1~5개 상품을 요청할 수 있어요', '6개 이상은 담을 수 없다');

-- 3. 원자성: 둘째 상품이 실패하면 첫째도 만들어지지 않는다 -----------------------------------------------
select throws_ok(format($$ select public.customer_request_order(jsonb_build_array(jsonb_build_object('slug', %L), jsonb_build_object('slug', 'nothing')), %L::date) $$, :'sa', :'today'::date + 10),
  'P0002', null, '없는 상품이 섞이면 주문 전체가 실패한다');
select is((select count(*)::int from public.my_orders()), 0, '실패한 주문은 남지 않는다');
select is((select count(*)::int from public.my_reservations()), 0, '실패한 주문의 하위 요청도 남지 않는다');
select throws_ok(format($$ select public.customer_request_order(jsonb_build_array(jsonb_build_object('slug', %L), jsonb_build_object('slug', %L)), %L::date) $$, :'sa', :'sb', :'today'::date + 5),
  '22023', '메이트가 열어 둔 날짜만 요청할 수 있어요', '열리지 않은 날짜면 주문 전체가 실패한다');
select is((select count(*)::int from public.my_reservations()), 0, '날짜 오류로 실패해도 하위 요청이 남지 않는다');

-- 4. 패키지 주문: 두 메이트에게 한 번에 요청 --------------------------------------------------------------
select set_config('t.o1', public.customer_request_order(
  jsonb_build_array(jsonb_build_object('slug', :'sa'), jsonb_build_object('slug', :'sb')), :'today'::date + 10, '봄 야외 결혼식이에요')::text, false);
select is((select status from public.my_orders() where order_id = current_setting('t.o1')::uuid), 'pending', '새 패키지 주문은 응답 대기다');
select is((select jsonb_array_length(items) from public.my_orders() where order_id = current_setting('t.o1')::uuid), 2, '하위 요청이 2개 연결된다');
select is((select count(*)::int from public.my_reservations()), 2, '사업자별 하위 요청이 따로 만들어진다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'reservation.requested' and user_id in (:'a', :'b')), 2, '두 사업자 모두에게 알림이 간다');

-- 5. 사업자별 처리와 부모 상태 계산 (자동 조치 없음) ----------------------------------------------------
select pg_temp.login_as(:'a');
select is((select count(*)::int from public.provider_reservations()), 1, '사업자 A는 자기 하위 요청만 본다');
select public.provider_respond_reservation((select id from public.provider_reservations() limit 1), 'accept');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select status from public.my_orders() where order_id = current_setting('t.o1')::uuid), 'pending', '한 곳만 응답하면 부모는 계속 대기다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select public.provider_respond_reservation((select id from public.provider_reservations() limit 1), 'decline', '그날은 어려워요');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select status from public.my_orders() where order_id = current_setting('t.o1')::uuid), 'partial', '확정과 거절이 섞이면 부모는 partial(고객 결정 필요)이다');
select is((select count(*)::int from public.my_reservations() where status = 'accepted'), 1, '일부 거절이 있어도 확정된 요청은 자동으로 취소되지 않는다');
select pg_temp.logout();

-- 6. 다른 고객은 주문을 볼 수 없다 / 상태 계산 함수 ---------------------------------------------------------
select pg_temp.login_as(:'d');
select is((select count(*)::int from public.my_orders()), 0, '다른 고객은 남의 주문을 볼 수 없다');
select pg_temp.logout();
select is(private.order_status(array['accepted', 'accepted']), 'confirmed', '모두 확정이면 confirmed');
select is(private.order_status(array['accepted', 'requested']), 'pending', '대기가 하나라도 있으면 pending');
select is(private.order_status(array['declined', 'cancelled']), 'closed', '확정이 없으면 closed');
select is(private.order_status(array['accepted', 'cancelled']), 'partial', '확정과 취소가 섞이면 partial');

-- 7. 변경 금지 --------------------------------------------------------------------------------------
select throws_ok(format($$ update public.product_orders set note = 'x' where id = %L $$, current_setting('t.o1')), '42501', null, '주문은 수정할 수 없다');
select throws_ok(format($$ delete from public.product_order_items where order_id = %L $$, current_setting('t.o1')), '42501', null, '주문 항목은 삭제할 수 없다');

select * from finish();
rollback;
