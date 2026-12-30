-- 메이트 하루 예약 가능 수: 다른 상품·팀 상품까지 합쳐 한도를 지킨다. 신청은 자리를 차지하지 않고 확정만 차지한다
-- 대상: public.provider_profiles.daily_capacity, public.product_reservations, public.product_team_members
begin;
\ir _helpers.psql
select plan(41);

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
select pg_temp.create_member('xa9@test.local', 'mcProvA') as a \gset
select pg_temp.create_member('xb9@test.local', 'mcProvB') as b \gset
select pg_temp.create_member('xc9@test.local', 'mcCustC') as c \gset
select pg_temp.create_member('xd9@test.local', 'mcCustD') as d \gset
select pg_temp.create_member('xe9@test.local', 'mcAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e', 'm-a', '{감성적인}');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e', 'm-b');
select pg_temp.publish(:'a', 'emcee', '사회 상품', 300000) as sa \gset
select pg_temp.publish(:'b', 'singer', '축가 상품', 500000) as sb \gset
select (now() at time zone 'Asia/Seoul')::date + 10 as day \gset
select pg_temp.publish(:'a', 'emcee', '사회 상품 2', 400000) as sa2 \gset
select id::text as pa from public.products where slug = :'sa' \gset
select id::text as pa2 from public.products where slug = :'sa2' \gset
select id::text as pb from public.products where slug = :'sb' \gset
-- 확정 건수 (날짜별)
create or replace function pg_temp.st(p_id text) returns text language sql security definer as $$ select status from public.product_reservations where id = p_id::uuid $$;

-- 1. 기본값·권한·범위 -------------------------------------------------------------------------
select is((select daily_capacity from public.provider_profiles where user_id = :'a'::uuid), 1, '기본은 하루 1건이다');
select pg_temp.login_anon();
select throws_ok($$ select public.provider_set_booking_capacity(3) $$, '42501', null, '비로그인은 바꿀 수 없다');
select throws_ok($$ select public.my_booking_capacity() $$, '42501', null, '비로그인은 조회할 수 없다');
select throws_ok($$ select * from public.my_booked_days(current_date, current_date) $$, '42501', null, '비로그인은 확정 일정을 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select public.provider_set_booking_capacity(3) $$, '42501', '활동 중인 메이트만 바꿀 수 있어요', '메이트가 아닌 회원은 바꿀 수 없다');
select throws_ok($$ update public.provider_profiles set daily_capacity = 9 $$, '42501', null, '표를 직접 고칠 수 없다');
select throws_ok(format($$ select private.lock_product_day(%L, current_date) $$, :'pa'), '42501', null, '내부 함수는 직접 부를 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok($$ select public.provider_set_booking_capacity(0) $$, '22023', null, '0건은 안 된다');
select throws_ok($$ select public.provider_set_booking_capacity(51) $$, '22023', null, '50건을 넘길 수 없다');
select throws_ok($$ select public.provider_set_booking_capacity(null) $$, '22023', null, '빈 값은 안 된다');
select is(public.my_booking_capacity(), 1, '본인 설정을 본다');
select pg_temp.logout();

-- 2. 상품 두 개를 가진 메이트: 신청은 자리를 차지하지 않는다 --------------------------------------
select pg_temp.login_as(:'c');
select set_config('t.c1', public.customer_request_reservation(:'sa', :'day')::text, false);
select pg_temp.logout();
select is((select count(*)::int from public.public_product_open_days(:'sa') d where d = :'day'), 1, '신청만으로는 날짜가 마감되지 않는다');
select is((select count(*)::int from public.public_product_open_days(:'sa2') d where d = :'day'), 1, '다른 상품도 그대로 열려 있다');
select pg_temp.login_as(:'d');
select set_config('t.d1', public.customer_request_reservation(:'sa2', :'day')::text, false);
select set_config('t.d2', public.customer_request_reservation(:'sa2', :'day'::date + 1)::text, false);
select pg_temp.logout();

-- 3. 확정하면 같은 메이트의 다른 상품도 그날 마감된다 -------------------------------------------
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(current_setting('t.c1')::uuid, 'accept'), 'accepted', '한 건을 확정한다');
select is((select booked from public.my_booked_days(:'day', :'day'::date + 5) where day = :'day'), 1, '일정표에 확정 1건이 보인다');
select pg_temp.logout();
select is(pg_temp.st(current_setting('t.d1')), 'declined', '같은 날 다른 상품의 신청은 자동 거절된다');
select is(pg_temp.st(current_setting('t.d2')), 'requested', '다른 날 신청은 그대로 남는다');
select is((select count(*)::int from public.public_product_open_days(:'sa2') d where d = :'day'), 0, '다른 상품에서도 그날이 사라진다');
select is((select count(*)::int from public.public_list_products_open_on(:'day', 'emcee')), 0, '날짜 검색에도 나오지 않는다');
select is((select count(*)::int from public.public_search_products(p_day => :'day', p_category => 'emcee')), 0, '상품 검색에도 나오지 않는다');
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date) $$, :'sa2', :'day'), '22023', null, '마감된 날은 새로 신청할 수 없다');
select pg_temp.logout();
-- 어떤 경로로도 우회할 수 없다 (표에 직접 확정을 넣어도 막힌다)
select throws_ok(format($$ insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
  select p.id, p.published_version_id, p.provider_id, %L, %L::date, '우회', 'accepted', now() from public.products p where p.id = %L $$, :'d', :'day', :'pa2'), '23505', null, '직접 넣어도 한도를 넘지 못한다');

-- 4. 날짜 변경도 다른 상품의 확정과 겹치면 막힌다 ------------------------------------------------
select pg_temp.login_as(:'d');
select set_config('t.d3', public.customer_request_reservation(:'sa2', :'day'::date + 2)::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select public.provider_respond_reservation(current_setting('t.d3')::uuid, 'accept');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'reschedule', %L::date) $$, current_setting('t.d3'), :'day'), '22023', null, '마감된 날로 변경을 요청할 수 없다');
select set_config('t.ch', public.customer_request_reservation_change(current_setting('t.d3')::uuid, 'reschedule', :'day'::date + 3)::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'c');
select set_config('t.c2', public.customer_request_reservation(:'sa', :'day'::date + 3)::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select public.provider_respond_reservation(current_setting('t.c2')::uuid, 'accept');
select throws_ok(format($$ select public.provider_respond_reservation_change(%L, 'approve') $$, current_setting('t.ch')), '22023', '변경하려는 날짜에 이미 확정된 예약이 있어요', '그사이 찬 날로는 변경을 승인할 수 없다');

-- 5. 취소하면 자리가 다시 난다 ------------------------------------------------------------------
select lives_ok(format($$ select public.provider_cancel_reservation(%L, '개인 사정으로 취소합니다') $$, current_setting('t.c1')), '확정 예약을 취소한다');
select pg_temp.logout();
select is((select count(*)::int from public.public_product_open_days(:'sa2') d where d = :'day'), 1, '취소하면 다른 상품도 다시 열린다');

-- 6. 여러 팀을 운영하면 늘릴 수 있다 (같은 상품도 하루 여러 건) ------------------------------------
select pg_temp.login_as(:'a');
select is(public.provider_set_booking_capacity(2), 2, '하루 2건으로 늘린다');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action = 'provider.booking_capacity' and target_id = :'a'), 1, '변경 기록이 남는다');
select pg_temp.login_as(:'c');
select set_config('t.c3', public.customer_request_reservation(:'sa', :'day'::date + 5)::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'d');
select set_config('t.d5', public.customer_request_reservation(:'sa', :'day'::date + 5)::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select public.provider_respond_reservation(current_setting('t.c3')::uuid, 'accept');
select pg_temp.logout();
select is(pg_temp.st(current_setting('t.d5')), 'requested', '자리가 남으면 다른 신청을 거절하지 않는다');
select is((select count(*)::int from public.public_product_open_days(:'sa') d where d = :'day'::date + 5), 1, '자리가 남으면 계속 열려 있다');
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(current_setting('t.d5')::uuid, 'accept'), 'accepted', '같은 상품 두 번째도 확정된다');
select pg_temp.logout();
select is((select count(*)::int from public.public_product_open_days(:'sa2') d where d = :'day'::date + 5), 0, '두 건이 차면 마감된다');
select pg_temp.login_as(:'a');
select lives_ok($$ select public.provider_set_booking_capacity(1) $$, '한도를 줄여도 이미 확정된 예약은 그대로다');
select pg_temp.logout();
select is((select count(*)::int from public.product_reservations where provider_id = :'a'::uuid and event_day = :'day'::date + 5 and status = 'accepted'), 2, '확정 예약 2건이 유지된다');
select pg_temp.login_as(:'e', 'aal2');
select is((select count(*)::int from public.admin_reservation_consistency() where kind = 'double_accepted'), 2, '한도를 넘긴 날은 관리자 점검에 보인다');
select pg_temp.logout();

-- 7. 팀 상품: 구성원의 자리도 함께 차지한다 ------------------------------------------------------
select pg_temp.login_as(:'a');
select public.provider_invite_team_member(:'pa2', 'm-b', '축가');
select set_config('t.t', (select id from public.my_product_team(:'pa2'))::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'c');
select set_config('t.b1', public.customer_request_reservation(:'sb', :'day'::date + 2)::text, false);
select set_config('t.b2', public.customer_request_reservation(:'sb', :'day'::date + 6)::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'b');
select public.provider_respond_reservation(current_setting('t.b1')::uuid, 'accept');
select throws_ok(format($$ select public.provider_respond_team_invite(%L, true) $$, current_setting('t.t')), '22023', null, '이미 확정된 일정이 겹치면 팀에 들어갈 수 없다');
select public.provider_cancel_reservation(current_setting('t.b1')::uuid, '팀 일정 때문에 취소합니다');
select lives_ok(format($$ select public.provider_respond_team_invite(%L, true) $$, current_setting('t.t')), '겹치지 않으면 팀에 들어간다');
select public.provider_respond_reservation(current_setting('t.b2')::uuid, 'accept');
select pg_temp.logout();
select is((select count(*)::int from public.public_product_open_days(:'sa2') d where d = :'day'::date + 6), 0, '구성원이 찬 날은 팀 상품도 마감된다');
select is((select count(*)::int from public.public_product_open_days(:'sa') d where d = :'day'::date + 6), 1, '팀과 상관없는 대표의 다른 상품은 열려 있다');
select is((select count(*)::int from public.public_product_open_days(:'sb') d where d = :'day'::date + 2), 0, '팀 상품에 확정된 날은 구성원의 개인 상품도 마감된다');
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L::date + 7, '서울', '{emcee,singer}', jsonb_build_array(jsonb_build_object('slug', %L), jsonb_build_object('slug', %L))) $$, :'day', :'sa', :'sa2'), '22023', null, '같은 메이트 상품을 자리보다 많이 담을 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
