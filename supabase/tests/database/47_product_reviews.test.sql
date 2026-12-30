-- 상품 후기·신뢰도: 확정+행사일 지난 예약만, 예약당 1개, 본인만, 수정·삭제 금지, 메이트 답글, 운영 숨김, 공개 요약
-- 대상 테이블: public.product_reviews
begin;
\ir _helpers.psql
select plan(34);

select pg_temp.create_member('va@test.local', 'revProvA') as a \gset
select pg_temp.create_member('vb@test.local', 'revProvB') as b \gset
select pg_temp.create_member('vc@test.local', 'revCustC') as c \gset
select pg_temp.create_member('vd@test.local', 'revCustD') as d \gset
select pg_temp.create_member('ve@test.local', 'revAdmin') as e \gset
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
insert into public.products (provider_id, category_slug) values (:'a', 'emcee'), (:'b', 'singer');
select id::text as pa, slug as sa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
select id, 1, '후기 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능' from public.products;
update public.product_versions set status = 'submitted', submitted_at = now();
update public.product_versions set status = 'approved', reviewed_at = now();
update public.products p set published_version_id = (select id from public.product_versions where product_id = p.id);
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset

-- 예약 4건(고객 c): 확정+지난 날짜 2건, 확정+미래 1건, 대기 1건. 고객 d: 확정+지난 날짜 1건
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', :'today'::date - 10, '후기 상품', 'accepted', now()),
       (:'pa', :'va', :'a', :'c', :'today'::date - 9, '후기 상품', 'accepted', now()),
       (:'pa', :'va', :'a', :'c', :'today'::date + 9, '후기 상품', 'accepted', now()),
       (:'pa', :'va', :'a', :'c', :'today'::date - 8, '후기 상품', 'requested', null),
       (:'pa', :'va', :'a', :'d', :'today'::date - 7, '후기 상품', 'accepted', now());
select id::text as r1 from public.product_reservations where event_day = :'today'::date - 10 \gset
select id::text as r2 from public.product_reservations where event_day = :'today'::date - 9 \gset
select id::text as rf from public.product_reservations where event_day = :'today'::date + 9 \gset
select id::text as rq from public.product_reservations where event_day = :'today'::date - 8 \gset
select id::text as rd from public.product_reservations where event_day = :'today'::date - 7 \gset

-- 1. 접근 제한 ----------------------------------------------------------------------------------
select pg_temp.login_anon();
select throws_ok($$ select * from public.product_reviews $$, '42501', null, '비로그인은 후기 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 5, '아주 좋은 진행이었어요 감사합니다') $$, :'r1'), '42501', null, '비로그인은 후기를 쓸 수 없다');
select throws_ok($$ select public.provider_product_reviews() $$, '42501', null, '비로그인은 받은 후기를 볼 수 없다');
select throws_ok($$ select public.admin_list_reservation_reviews() $$, '42501', null, '비로그인은 운영 후기 목록을 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.product_reviews $$, '42501', null, '로그인 회원도 후기 표를 직접 읽을 수 없다');

-- 2. 작성 조건 ----------------------------------------------------------------------------------
select is((select count(*)::int from public.my_reviewable_reservations()), 2, '후기를 쓸 수 있는 예약은 확정+행사일이 지난 2건이다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 5, '아주 좋은 진행이었어요 감사합니다') $$, :'rf'), '22023', '행사일이 지난 뒤에 후기를 쓸 수 있어요', '행사일 전에는 후기를 쓸 수 없다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 5, '아주 좋은 진행이었어요 감사합니다') $$, :'rq'), '22023', '확정된 예약에만 후기를 쓸 수 있어요', '확정되지 않은 예약에는 후기를 쓸 수 없다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 5, '아주 좋은 진행이었어요 감사합니다') $$, :'rd'), 'P0002', null, '다른 고객의 예약에는 후기를 쓸 수 없다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 6, '아주 좋은 진행이었어요 감사합니다') $$, :'r1'), '22023', null, '별점은 5점을 넘을 수 없다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 0, '아주 좋은 진행이었어요 감사합니다') $$, :'r1'), '22023', null, '별점은 1점 미만일 수 없다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 5, '짧아요') $$, :'r1'), '22023', null, '후기가 10자 미만이면 거부한다');
select throws_ok(format($$ select public.customer_write_product_review(%L, 5, repeat('가', 1001)) $$, :'r1'), '22023', null, '후기가 1000자를 넘으면 거부한다');
select set_config('t.v1', public.customer_write_product_review(:'r1'::uuid, 5, '  아주 좋은 진행이었어요 감사합니다  ')::text, false);
select throws_ok(format($$ select public.customer_write_product_review(%L, 4, '또 쓰는 후기입니다 두 번째예요') $$, :'r1'), '22023', '이미 후기를 남긴 예약이에요', '한 예약에 후기는 한 번만 쓸 수 있다');
select is((select count(*)::int from public.my_reviewable_reservations()), 1, '쓴 예약은 후기 대상에서 빠진다');
select set_config('t.v2', public.customer_write_product_review(:'r2'::uuid, 3, '보통이었어요, 시간 약속이 아쉬웠어요')::text, false);
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'review.created'), 2, '메이트에게 후기 알림이 간다');

-- 3. 공개 요약 ----------------------------------------------------------------------------------
select pg_temp.login_anon();
select is((public.public_get_product_reviews(:'sa') -> 'product' ->> 'count')::int, 2, '공개 후기는 2개다');
select is((public.public_get_product_reviews(:'sa') -> 'product' ->> 'avg')::numeric, 4.0, '평균 별점은 4.0이다');
select is((public.public_get_product_reviews(:'sa') -> 'provider' ->> 'completed')::int, 3, '메이트의 진행 실적은 확정+지난 예약 3건이다');
select is(public.public_get_product_reviews(:'sa') -> 'items' -> 0 ->> 'author', 'r***', '작성자는 첫 글자만 보인다');
select is(public.public_get_product_reviews(:'sa') -> 'items' -> 0 ? 'customer_id', false, '작성자 식별자는 공개되지 않는다');
select pg_temp.logout();

-- 4. 사업자: 받은 후기와 답글 ----------------------------------------------------------------------------
select pg_temp.login_as(:'b');
select is((select count(*)::int from public.provider_product_reviews()), 0, '다른 메이트는 후기가 보이지 않는다');
select throws_ok(format($$ select public.provider_reply_product_review(%L, '감사합니다') $$, current_setting('t.v1')), 'P0002', null, '다른 메이트는 답글을 달 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select count(*)::int from public.provider_product_reviews()), 2, '메이트는 받은 후기 2개를 본다');
select throws_ok(format($$ select public.provider_reply_product_review(%L, '네') $$, current_setting('t.v1')), '22023', null, '답글이 2자 미만이면 거부한다');
select lives_ok(format($$ select public.provider_reply_product_review(%L, '감사합니다, 또 뵙겠습니다') $$, current_setting('t.v1')), '메이트가 답글을 달 수 있다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select count(*)::int from jsonb_array_elements(public.public_get_product_reviews(:'sa') -> 'items') e where e ->> 'reply' = '감사합니다, 또 뵙겠습니다'), 1, '답글이 공개 후기에 함께 보인다');
select pg_temp.logout();

-- 5. 운영: 숨김 ----------------------------------------------------------------------------------
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.admin_hide_reservation_review(%L, true, '부적절한 내용') $$, current_setting('t.v2')), '42501', null, '일반 회원은 후기를 숨길 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select throws_ok(format($$ select public.admin_hide_reservation_review(%L, true, '') $$, current_setting('t.v2')), '22023', '사유를 입력하세요', '사유 없이는 숨길 수 없다');
select lives_ok(format($$ select public.admin_hide_reservation_review(%L, true, '부적절한 내용') $$, current_setting('t.v2')), '관리자는 후기를 숨길 수 있다');
select is((select count(*)::int from public.admin_list_reservation_reviews(true)), 1, '관리자 목록에서 숨긴 후기가 보인다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((public.public_get_product_reviews(:'sa') -> 'product' ->> 'avg')::numeric, 5.0, '숨긴 후기는 평균에서 빠진다');
select pg_temp.logout();

-- 6. 변경 금지 ----------------------------------------------------------------------------------
select throws_ok(format($$ update public.product_reviews set rating = 1 where id = %L $$, current_setting('t.v1')), '23514', null, '작성한 후기의 별점은 바꿀 수 없다');
select throws_ok(format($$ delete from public.product_reviews where id = %L $$, current_setting('t.v1')), '42501', null, '후기는 삭제할 수 없다');

select * from finish();
rollback;
