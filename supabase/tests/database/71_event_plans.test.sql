-- 행사 맞춤 구성: 후보 조건, 저장 검증, 전문가 참여 여부(가격 제안 금지·개인정보 비공개), 예약 연결
-- 대상 테이블: public.event_plans, public.event_plan_invites
begin;
\ir _helpers.psql
select plan(33);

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


select pg_temp.publish(:'b', 'singer', '부산 축가', 100000, '부산') as sbusan \gset
select pg_temp.login_anon();
select throws_ok($$ select * from public.event_plans $$, '42501', null, '비로그인은 구성 표를 읽을 수 없다');
select throws_ok($$ select * from public.event_plan_invites $$, '42501', null, '비로그인은 참여 표를 읽을 수 없다');
select is(jsonb_array_length(public.public_plan_candidates('wedding', :'day', '서울', '{emcee,singer}')), 2, '날짜·지역이 맞는 등록 상품만 후보가 된다');
select is(jsonb_array_length(public.public_plan_candidates('wedding', :'day', '부산', '{emcee,singer}')), 1, '지역이 다르면 빠진다');
select is(public.public_plan_candidates('wedding', :'day'::date + 30, '서울', '{emcee,singer}'), '[]'::jsonb, '열리지 않은 날짜면 후보가 없다');
select is(public.public_plan_candidates('corporate', :'day', '서울', '{emcee,singer}'), '[]'::jsonb, '행사 종류가 다르면 후보가 없다');
select is((public.public_plan_candidates('wedding', :'day', '서울', '{emcee}', '{감성}') -> 0 ->> 'style_hits')::int, 1, '분위기가 맞는 전문가를 표시한다');
select is((public.public_plan_candidates('wedding', :'day', '서울', '{emcee}', '{%%}') -> 0 ->> 'style_hits')::int, 0, '와일드카드 글자는 글자 그대로 찾는다');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L, '서울', '{emcee}', '[]') $$, :'day'), '42501', null, '비로그인은 저장할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L, '서울', '{emcee}', '[]') $$, :'day'), '22023', null, '고른 상품이 없으면 저장할 수 없다');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L, '서울', '{emcee,singer}', jsonb_build_array(jsonb_build_object('slug', %L))) $$, :'day', :'sbusan'), '22023', null, '조건에 맞지 않는 상품은 저장할 수 없다');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L, '서울', '{emcee}', jsonb_build_array(jsonb_build_object('slug', %L, 'options', '["없는옵션"]'::jsonb))) $$, :'day', :'sa'), '22023', null, '없는 옵션은 거부한다');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L, '서울', '{emcee}', jsonb_build_array(jsonb_build_object('slug', %L)), null, '', '{}', '010-1234-5678로 연락') $$, :'day', :'sa'), '22023', null, '요청사항에 전화번호를 적을 수 없다');
select set_config('t.p', public.customer_save_event_plan('wedding', :'day', '서울', '{emcee,singer}',
  jsonb_build_array(jsonb_build_object('slug', :'sa', 'options', '["연장"]'::jsonb), jsonb_build_object('slug', :'sb')), 2000000, '비밀예식장 3층', '{감성}', '차분하게 부탁드려요', true)::text, false);
select is((public.my_event_plans() -> 0 -> 'items' -> 0 ->> 'price')::int, 350000, '구성 가격은 등록 가격 + 옵션이다');
select is(jsonb_array_length(public.my_event_plans() -> 0 -> 'responses'), 2, '조건에 맞는 전문가 모두에게 물어본다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'event_plan.invited'), 2, '전문가에게 알림이 간다');

select pg_temp.login_as(:'d');
select is(public.my_event_plans(), '[]'::jsonb, '다른 고객은 볼 수 없다');
select throws_ok(format($$ select public.customer_book_event_plan(%L) $$, current_setting('t.p')), 'P0002', null, '다른 고객은 예약할 수 없다');
select throws_ok($$ select * from public.admin_list_event_plans() $$, '42501', null, '일반 회원은 관리자 현황을 볼 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'a');
select is((select count(*)::int from public.provider_event_invites()), 1, '전문가는 자기에게 온 행사만 본다');
select ok(not ((select to_jsonb(x)::text from public.provider_event_invites() x) ~ '비밀예식장|xxCustC|2000000'), '고객 이름·상세 장소·예산은 전문가에게 보이지 않는다');
select throws_ok($$ select public.provider_respond_event_invite((select id from public.provider_event_invites()), 'available', '25만원에 해드려요') $$, '22023', null, '전문가는 가격을 제안할 수 없다');
select throws_ok($$ select public.provider_respond_event_invite((select id from public.provider_event_invites()), 'consult', '') $$, '22023', null, '추가 상담은 이유가 필요하다');
select lives_ok($$ select public.provider_respond_event_invite((select id from public.provider_event_invites()), 'available', '참여할 수 있어요') $$, '참여 가능을 답할 수 있다');
select set_config('t.inv', (select id from public.provider_event_invites())::text, false);
select pg_temp.logout();
select is((select count(*)::int from public.product_reservations), 0, '참여 가능 답변만으로는 예약이 생기지 않는다');
select pg_temp.login_as(:'b');
select throws_ok(format($$ select public.provider_respond_event_invite(%L, 'available') $$, current_setting('t.inv')), 'P0002', null, '다른 전문가의 행사에는 답할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'c');
select lives_ok(format($$ select public.customer_book_event_plan(%L) $$, current_setting('t.p')), '구성을 예약한다');
select is((select jsonb_array_length(items) from public.my_orders()), 2, '전문가별 개별 예약이 하나의 주문으로 묶인다');
select is(public.my_event_plans() -> 0 ->> 'status', 'booked', '구성은 예약됨이 된다');
select throws_ok(format($$ select public.customer_book_event_plan(%L) $$, current_setting('t.p')), '22023', null, '두 번 예약할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok($$ select public.provider_respond_event_invite((select id from public.provider_event_invites()), 'unavailable') $$, '22023', null, '예약된 행사에는 더 답할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select is((select available from public.admin_list_event_plans()), 1::bigint, '관리자는 참여 현황을 본다');
select pg_temp.logout();
update public.profiles set status = 'withdrawn' where id = :'c';
select is((select venue || note from public.event_plans), '', '탈퇴하면 직접 적은 내용을 지운다');

select * from finish();
rollback;
