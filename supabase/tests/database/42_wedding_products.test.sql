-- 웨딩 상품: 직접 접근 차단, 등록·수정 검증, 심사 상태 전이, 공개 조건, 수정본(기존 공개 버전 유지), 데이터 분리·동결, 탈퇴 정리
-- 대상 테이블: public.event_types, public.products, public.product_versions,
--              public.product_version_options, public.product_version_photos
begin;
\ir _helpers.psql
select plan(139);

select pg_temp.create_member('pa@test.local', 'prodA') as a \gset
select pg_temp.create_member('pb@test.local', 'prodB') as b \gset
select pg_temp.create_member('pc@test.local', 'prodC') as c \gset
select pg_temp.create_member('pd@test.local', 'prodAdmin') as d \gset
select pg_temp.grant_role_direct(:'d', 'admin');

-- 입점·사업자 확인이 끝난 메이트를 만든다 (입점 흐름 자체는 40·41번 시험에서 검증)
create or replace function pg_temp.make_provider(p_user uuid, p_cat text, p_name text, p_number text, p_admin uuid)
returns void language sql as $$
  insert into public.provider_profiles (user_id, category_slug, display_name) values (p_user, p_cat, p_name);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name,
                                        business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', p_number, p_name, p_name, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_admin);
$$;
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'d');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'d');

-- 상품 내용을 한 번에 저장 (사진 개수·제목 지정)
create or replace function pg_temp.save_full(p_user uuid, p_version uuid, p_title text default '따뜻한 웨딩 사회', p_nphotos int default 2)
returns void language sql as $$
  select public.provider_save_product_version(
    p_version, p_title, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다. 사전 미팅 1회 포함.',
    'wedding', array['서울', '경기'], 300000, '식장 거리와 시간에 따라 달라져요', array['사전 미팅 1회', '큐시트 작성'],
    '행사 7일 전까지 무료 취소, 이후 협의',
    '[{"name":"리허설 추가","extra_price":50000,"description":"식 전날 리허설"},{"name":"영어 진행","extra_price":100000}]'::jsonb,
    (select coalesce(jsonb_agg(jsonb_build_object('path', p_user::text || '/p' || g || '.jpg', 'alt', '진행 모습') order by g), '[]'::jsonb)
       from generate_series(1, p_nphotos) g));
$$;

-- 1. 직접 접근 차단 · 권한 ---------------------------------------------------------
select pg_temp.login_anon();
select throws_ok($$ select * from public.products $$, '42501', null, '비로그인은 상품 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.product_versions $$, '42501', null, '비로그인은 상품 버전 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.product_version_options $$, '42501', null, '비로그인은 옵션 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.product_version_photos $$, '42501', null, '비로그인은 사진 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.event_types $$, '42501', null, '비로그인은 행사 유형 표를 직접 읽을 수 없다');
select is((select count(*)::int from public.list_event_types()), 1, '열린 행사(웨딩)만 함수로 누구나 읽을 수 있다');
select throws_ok($$ select public.provider_create_product() $$, '42501', null, '비로그인은 상품을 만들 수 없다');
select throws_ok($$ select public.admin_list_product_reviews() $$, '42501', null, '비로그인은 심사 함수를 쓸 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.products $$, '42501', null, '로그인 회원도 상품 표를 직접 읽을 수 없다');
select throws_ok($$ insert into public.products (provider_id, category_slug) values (gen_random_uuid(), 'emcee') $$, '42501', null, '로그인 회원도 상품 표에 직접 쓸 수 없다');
select throws_ok($$ select public.provider_create_product() $$, '42501', null, '입점하지 않은 회원은 상품을 만들 수 없다');
select throws_ok($$ select public.admin_review_product_version(gen_random_uuid(), 'approve', null) $$, '42501', null, '일반 회원은 심사할 수 없다');
select is((select count(*)::int from public.my_products()), 0, '입점하지 않은 회원의 내 상품 목록은 비어 있다');
select pg_temp.logout();

-- 2. 등록·저장 검증 ------------------------------------------------------------------
select pg_temp.login_as(:'a');
select set_config('t.p1', public.provider_create_product()::text, false);
select set_config('t.v1', (select version_id::text from public.my_product_versions(current_setting('t.p1')::uuid)), false);
select is((select status from public.my_product_versions(current_setting('t.p1')::uuid)), 'draft', '새 상품의 첫 버전은 초안이다');
select is((select category_slug from public.my_products()), 'emcee', '상품 분야는 메이트 분야로 자동 정해진다');
select throws_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, '22023', null, '내용 없이는 심사를 요청할 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'wedding', '{서울}', 1000, '', '{}', '', '[]'::jsonb,
  (select jsonb_agg(jsonb_build_object('path', %L || '/p' || g || '.jpg')) from generate_series(1, 9) g)) $$, current_setting('t.v1'), :'a'),
  '22023', '사진은 최대 8장까지예요', '사진은 9장 이상 저장할 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'wedding', '{서울}', 1000, '', '{}', '',
  (select jsonb_agg(jsonb_build_object('name', '옵션' || g)) from generate_series(1, 11) g), '[]'::jsonb) $$, current_setting('t.v1')),
  '22023', '옵션은 최대 10개까지예요', '옵션은 11개 이상 저장할 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'wedding', '{서울}', 1000, '', '{}', '', '[]'::jsonb,
  jsonb_build_array(jsonb_build_object('path', %L || '/x.jpg'))) $$, current_setting('t.v1'), :'b'),
  '22023', null, '다른 사람 폴더의 사진은 쓸 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'wedding', '{서울}', 1000, '', '{}', '', '[]'::jsonb,
  jsonb_build_array(jsonb_build_object('path', %L || '/../x.jpg'))) $$, current_setting('t.v1'), :'a'),
  '23514', null, '경로에 ..이 들어간 사진은 쓸 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'wedding', '{서울}', -1, '', '{}', '', '[]'::jsonb, '[]'::jsonb) $$,
  current_setting('t.v1')), '22023', null, '시작가가 음수면 저장할 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'wedding', '{서울}', 1000, '', '{}', '',
  '[{"name":"옵션","extra_price":"abc"}]'::jsonb, '[]'::jsonb) $$, current_setting('t.v1')),
  '22023', null, '옵션 추가 금액이 숫자가 아니면 저장할 수 없다');
select throws_ok(format($$ select public.provider_save_product_version(%L, '제목', '소개글입니다', '설명', 'no_such', '{서울}', 1000, '', '{}', '', '[]'::jsonb, '[]'::jsonb) $$,
  current_setting('t.v1')), '22023', null, '없는 행사 유형은 저장할 수 없다');
select lives_ok(format($$ select pg_temp.save_full(%L, %L, '따뜻한 웨딩 사회', 0) $$, :'a', current_setting('t.v1')), '사진 없이 임시 저장은 된다');
select throws_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, '22023', '사진을 1장 이상 올려 주세요', '사진이 없으면 심사를 요청할 수 없다');
select lives_ok(format($$ select pg_temp.save_full(%L, %L) $$, :'a', current_setting('t.v1')), '내용을 모두 채워 저장한다');
select is((select jsonb_array_length(public.my_product_version(current_setting('t.v1')::uuid) -> 'photos')), 2, '사진 2장이 저장된다');
select is((select jsonb_array_length(public.my_product_version(current_setting('t.v1')::uuid) -> 'options')), 2, '옵션 2개가 저장된다');
select pg_temp.logout();

-- 다른 메이트는 남의 상품을 만지지 못한다
select pg_temp.login_as(:'b');
select is((select count(*)::int from public.my_products()), 0, '다른 메이트는 내 상품 목록에서 남의 상품을 볼 수 없다');
select is(public.my_product_version(current_setting('t.v1')::uuid), null::jsonb, '다른 메이트는 남의 버전을 열 수 없다');
select throws_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, 'P0002', null, '다른 메이트는 남의 상품을 심사 요청할 수 없다');
select throws_ok($$ select public.provider_start_product_revision(current_setting('t.p1')::uuid) $$, 'P0002', null, '다른 메이트는 남의 상품 수정본을 만들 수 없다');
select throws_ok($$ select public.provider_set_product_archived(current_setting('t.p1')::uuid, true) $$, 'P0002', null, '다른 메이트는 남의 상품을 보관할 수 없다');
select pg_temp.logout();

-- 3. 심사 전에는 고객에게 보이지 않는다 ------------------------------------------------
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 0, '초안 상품은 고객 목록에 없다');
select pg_temp.logout();
select set_config('t.slug1', (select slug from public.products where id = current_setting('t.p1')::uuid), false);
select pg_temp.login_anon();
select is(public.public_get_product(current_setting('t.slug1')), null::jsonb, '초안 상품 상세는 고객에게 열리지 않는다');
select pg_temp.logout();

-- 4. 심사 요청 · 취소 · 잠금 -------------------------------------------------------------
select pg_temp.login_as(:'a');
select lives_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, '내용을 갖추면 심사를 요청할 수 있다');
select is((select status from public.my_product_versions(current_setting('t.p1')::uuid)), 'submitted', '심사 대기 상태가 된다');
select throws_ok(format($$ select pg_temp.save_full(%L, %L, '바꿔치기') $$, :'a', current_setting('t.v1')), '22023', null, '심사 대기 중에는 내용을 바꿀 수 없다');
select throws_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, '22023', null, '이미 요청한 버전은 다시 요청할 수 없다');
select throws_ok($$ select public.provider_start_product_revision(current_setting('t.p1')::uuid) $$, '22023', null, '진행 중인 버전이 있으면 수정본을 또 만들 수 없다');
select lives_ok($$ select public.provider_withdraw_product_version(current_setting('t.v1')::uuid) $$, '심사 요청을 취소할 수 있다');
select is((select status from public.my_product_versions(current_setting('t.p1')::uuid)), 'draft', '취소하면 초안으로 돌아간다');
select lives_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, '다시 심사를 요청한다');
select pg_temp.logout();
select throws_ok($$ update public.product_versions set title = '몰래 수정' where id = current_setting('t.v1')::uuid $$, '22023', null, '심사 대기 중 버전은 DB에서도 내용 변경이 막힌다');
select throws_ok($$ insert into public.product_version_options (version_id, position, name) values (current_setting('t.v1')::uuid, 5, '몰래 옵션') $$, '22023', null, '심사 대기 중 버전에는 옵션도 추가할 수 없다');

-- 5. 관리자 심사 -------------------------------------------------------------------------
select pg_temp.login_as(:'d');
select throws_ok($$ select public.admin_list_product_reviews() $$, '42501', null, '2단계 인증이 없으면 관리자도 심사 목록을 못 본다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select is((select count(*)::int from public.admin_list_product_reviews()), 1, '관리자는 심사 대기 상품을 본다');
select is((select is_revision from public.admin_list_product_reviews()), false, '첫 심사는 수정본이 아니다');
select is((select title from public.admin_list_product_reviews()), '따뜻한 웨딩 사회', '심사 목록에 상품명이 보인다');
select is(public.admin_get_product_version(current_setting('t.v1')::uuid) #>> '{provider,name}', '박사회', '심사 상세에 메이트 이름이 보인다');
select throws_ok($$ select public.admin_review_product_version(current_setting('t.v1')::uuid, 'request_revision', null) $$, '22023', null, '수정 요청에는 사유가 필요하다');
select throws_ok($$ select public.admin_review_product_version(current_setting('t.v1')::uuid, 'reject', ' ') $$, '22023', null, '반려에는 사유가 필요하다');
select throws_ok($$ select public.admin_review_product_version(current_setting('t.v1')::uuid, 'delete', null) $$, '22023', null, '알 수 없는 동작은 거부한다');
select is(public.admin_review_product_version(current_setting('t.v1')::uuid, 'request_revision', '사진을 더 선명한 것으로 바꿔 주세요'), 'revision_requested', '수정 요청을 보낸다');
select throws_ok($$ select public.admin_review_product_version(current_setting('t.v1')::uuid, 'approve', null) $$, '22023', null, '수정 요청 상태는 다시 심사 요청이 와야 처리할 수 있다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'product.revision_requested'), 1, '메이트에게 수정 요청 알림이 간다');

select pg_temp.login_as(:'a');
select is((select open_review_note from public.my_products()), '사진을 더 선명한 것으로 바꿔 주세요', '메이트는 수정 요청 사유를 볼 수 있다');
select lives_ok(format($$ select pg_temp.save_full(%L, %L, '수정 반영 웨딩 사회') $$, :'a', current_setting('t.v1')), '수정 요청 상태에서는 내용을 고칠 수 있다');
select lives_ok($$ select public.provider_submit_product_version(current_setting('t.v1')::uuid) $$, '고쳐서 다시 심사를 요청한다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select is(public.admin_review_product_version(current_setting('t.v1')::uuid, 'approve', null), 'approved', '관리자가 승인한다');
select throws_ok($$ select public.admin_review_product_version(current_setting('t.v1')::uuid, 'reject', '다시 반려') $$, '22023', null, '이미 처리한 버전은 다시 처리할 수 없다');
select pg_temp.logout();
select is((select published_version_id from public.products where id = current_setting('t.p1')::uuid), current_setting('t.v1')::uuid, '승인하면 그 버전이 공개 버전이 된다');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'product.approved'), 1, '메이트에게 승인 알림이 간다');

-- 6. 고객 조회 ------------------------------------------------------------------------------
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 1, '승인된 상품은 비로그인 고객에게 보인다');
select is((select title from public.public_list_products()), '수정 반영 웨딩 사회', '목록에 승인된 내용이 보인다');
select is((select cover_path from public.public_list_products()), :'a' || '/p1.jpg', '목록의 대표 사진은 첫 번째 사진이다');
select is((select count(*)::int from public.public_list_products('emcee')), 1, '분야로 거를 수 있다');
select is((select count(*)::int from public.public_list_products('singer')), 0, '다른 분야에는 나오지 않는다');
select is((select count(*)::int from public.public_list_products(null, 'wedding')), 1, '행사 유형으로 거를 수 있다');
select is((select count(*)::int from public.public_list_products(null, 'corporate')), 0, '다른 행사 유형에는 나오지 않는다');
select is((select count(*)::int from public.public_list_products(null, null, '서울')), 1, '지역으로 거를 수 있다');
select is((select count(*)::int from public.public_list_products(null, null, '부산')), 0, '다른 지역에는 나오지 않는다');
select is(public.public_get_product(current_setting('t.slug1')) ->> 'title', '수정 반영 웨딩 사회', '상세에 승인된 내용이 보인다');
select is(jsonb_array_length(public.public_get_product(current_setting('t.slug1')) -> 'options'), 2, '상세에 옵션이 보인다');
select is(jsonb_array_length(public.public_get_product(current_setting('t.slug1')) -> 'photos'), 2, '상세에 사진이 보인다');
select is(public.public_get_product(current_setting('t.slug1')) #>> '{provider,name}', '박사회', '상세에 메이트 이름이 보인다');
select ok(not (public.public_get_product(current_setting('t.slug1')) ?| array['review_note', 'status', 'version_id', 'product_id', 'submitted_at']), '상세에 심사 메모·내부 식별자는 나오지 않는다');
select pg_temp.logout();

-- 7. 수정본: 승인 전까지 기존 공개 버전 유지, 반려돼도 유지, 승인 후에만 교체 -------------------------
select pg_temp.login_as(:'a');
select set_config('t.v2', public.provider_start_product_revision(current_setting('t.p1')::uuid)::text, false);
select is((select version_no from public.my_product_versions(current_setting('t.p1')::uuid) where version_id = current_setting('t.v2')::uuid), 2, '수정본은 새 버전 번호를 받는다');
select is((select title from public.my_product_versions(current_setting('t.p1')::uuid) where version_id = current_setting('t.v2')::uuid), '수정 반영 웨딩 사회', '수정본은 공개 중인 버전을 복사해서 시작한다');
select is(jsonb_array_length(public.my_product_version(current_setting('t.v2')::uuid) -> 'photos'), 2, '수정본에 사진이 복사된다');
select lives_ok($$ select public.provider_save_product_version(current_setting('t.v2')::uuid, '새 제목 웨딩 사회', '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다. 사전 미팅 1회 포함.',
  'wedding', '{서울}', 250000, '', '{}', '행사 7일 전까지 무료 취소, 이후 협의', '[{"name":"단일 옵션","extra_price":0}]'::jsonb, '[]'::jsonb) $$, '수정본 내용을 바꾸고 사진을 비운다');
select is(jsonb_array_length(public.my_product_version(current_setting('t.v1')::uuid) -> 'options'), 2, '수정본을 바꿔도 공개 버전의 옵션은 그대로다');
select is(jsonb_array_length(public.my_product_version(current_setting('t.v1')::uuid) -> 'photos'), 2, '수정본을 바꿔도 공개 버전의 사진은 그대로다');
select throws_ok($$ select public.provider_submit_product_version(current_setting('t.v2')::uuid) $$, '22023', '사진을 1장 이상 올려 주세요', '사진이 없는 수정본은 심사를 요청할 수 없다');
select lives_ok(format($$ select pg_temp.save_full(%L, %L, '새 제목 웨딩 사회') $$, :'a', current_setting('t.v2')), '수정본에 사진을 다시 채운다');
select lives_ok($$ select public.provider_submit_product_version(current_setting('t.v2')::uuid) $$, '수정본을 심사 요청한다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select title from public.public_list_products()), '수정 반영 웨딩 사회', '수정본 심사 대기 중에도 고객에게는 기존 승인 버전이 보인다');
select is(public.public_get_product(current_setting('t.slug1')) ->> 'title', '수정 반영 웨딩 사회', '상세도 기존 승인 버전이다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select is((select is_revision from public.admin_list_product_reviews() where version_id = current_setting('t.v2')::uuid), true, '관리자 목록에서 수정본으로 표시된다');
select is(public.admin_get_product_version(current_setting('t.v2')::uuid) #>> '{current_published,title}', '수정 반영 웨딩 사회', '관리자는 현재 공개 중인 내용과 비교할 수 있다');
select is(public.admin_review_product_version(current_setting('t.v2')::uuid, 'reject', '가격 안내가 모호합니다'), 'rejected', '수정본을 반려한다');
select pg_temp.logout();
select is((select published_version_id from public.products where id = current_setting('t.p1')::uuid), current_setting('t.v1')::uuid, '수정본이 반려돼도 공개 버전 지정은 그대로다');
select is((select status from public.product_versions where id = current_setting('t.v1')::uuid), 'approved', '기존 승인 버전은 승인 상태를 유지한다');
select pg_temp.login_anon();
select is((select title from public.public_list_products()), '수정 반영 웨딩 사회', '수정본이 반려돼도 고객에게는 기존 승인 버전이 보인다');
select pg_temp.logout();

select pg_temp.login_as(:'a');
select set_config('t.v3', public.provider_start_product_revision(current_setting('t.p1')::uuid)::text, false);
select is((select title from public.my_product_versions(current_setting('t.p1')::uuid) where version_id = current_setting('t.v3')::uuid), '수정 반영 웨딩 사회', '반려된 수정본이 아니라 공개 중인 버전에서 다시 시작한다');
select lives_ok(format($$ select pg_temp.save_full(%L, %L, '최종 제목 웨딩 사회') $$, :'a', current_setting('t.v3')), '새 수정본을 고친다');
select lives_ok($$ select public.provider_submit_product_version(current_setting('t.v3')::uuid) $$, '새 수정본을 심사 요청한다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select is(public.admin_review_product_version(current_setting('t.v3')::uuid, 'approve', null), 'approved', '수정본을 승인한다');
select pg_temp.logout();
select is((select published_version_id from public.products where id = current_setting('t.p1')::uuid), current_setting('t.v3')::uuid, '승인하면 공개 버전이 수정본으로 교체된다');
select is((select status from public.product_versions where id = current_setting('t.v1')::uuid), 'superseded', '교체된 기존 버전은 대체됨 상태가 된다');
select is((select count(*)::int from public.product_versions where product_id = current_setting('t.p1')::uuid and status = 'approved'), 1, '승인된 버전은 항상 하나다');
select is((select title from public.product_versions where id = current_setting('t.v1')::uuid), '수정 반영 웨딩 사회', '교체된 기존 버전의 내용은 그대로 보존된다');
select pg_temp.login_anon();
select is((select title from public.public_list_products()), '최종 제목 웨딩 사회', '승인 후에야 고객에게 수정본이 보인다');
select pg_temp.logout();

-- 8. 데이터 분리·동결 (DB 안전장치) -------------------------------------------------------
select throws_ok($$ update public.product_versions set title = '덮어쓰기' where id = current_setting('t.v1')::uuid $$, '22023', null, '대체된 버전의 내용은 바꿀 수 없다');
select throws_ok($$ update public.product_versions set title = '덮어쓰기' where id = current_setting('t.v3')::uuid $$, '22023', null, '공개 중인 버전의 내용은 바꿀 수 없다');
select throws_ok($$ update public.product_versions set status = 'approved' where id = current_setting('t.v1')::uuid $$, '22023', null, '대체된 버전을 다시 승인 상태로 돌릴 수 없다');
select throws_ok($$ update public.product_versions set status = 'draft' where id = current_setting('t.v3')::uuid $$, '22023', null, '승인된 버전을 초안으로 돌릴 수 없다');
select throws_ok($$ insert into public.product_version_options (version_id, position, name) values (current_setting('t.v3')::uuid, 7, '몰래 옵션') $$, '22023', null, '공개 중인 버전에는 옵션을 추가할 수 없다');
select throws_ok($$ delete from public.product_version_photos where version_id = current_setting('t.v3')::uuid $$, '22023', null, '공개 중인 버전의 사진은 지울 수 없다');
select throws_ok($$ update public.products set published_version_id = current_setting('t.v1')::uuid where id = current_setting('t.p1')::uuid $$, '22023', null, '대체된 버전을 공개 버전으로 되돌릴 수 없다');
select throws_ok($$ update public.products set published_version_id = null where id = current_setting('t.p1')::uuid $$, '22023', null, '공개 버전 지정은 해제할 수 없다');
select throws_ok($$ update public.products set provider_id = (select user_id from public.provider_profiles where display_name = '이축가') where id = current_setting('t.p1')::uuid $$, '22023', null, '상품의 메이트는 바꿀 수 없다');
select throws_ok($$ delete from public.product_versions where id = current_setting('t.v1')::uuid $$, '42501', null, '버전은 삭제할 수 없다');
select throws_ok($$ delete from public.products where id = current_setting('t.p1')::uuid $$, '42501', null, '상품은 삭제할 수 없다');

-- 다른 상품의 버전은 공개 버전으로 지정할 수 없다
select pg_temp.login_as(:'b');
select set_config('t.p2', public.provider_create_product()::text, false);
select set_config('t.v4', (select version_id::text from public.my_product_versions(current_setting('t.p2')::uuid)), false);
select pg_temp.logout();
select throws_ok($$ update public.products set published_version_id = current_setting('t.v4')::uuid where id = current_setting('t.p1')::uuid $$, '22023', null, '다른 상품의 버전은 공개 버전으로 지정할 수 없다');

-- 9. 공개 조건: 보관·판매 중지·자격 상실 ---------------------------------------------------------
select pg_temp.login_as(:'a');
select lives_ok($$ select public.provider_set_product_archived(current_setting('t.p1')::uuid, true) $$, '메이트가 상품을 보관한다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 0, '보관한 상품은 고객에게 보이지 않는다');
select is(public.public_get_product(current_setting('t.slug1')), null::jsonb, '보관한 상품 상세도 열리지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select lives_ok($$ select public.provider_set_product_archived(current_setting('t.p1')::uuid, false) $$, '보관을 해제한다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select throws_ok($$ select public.admin_set_product_suspension(current_setting('t.p1')::uuid, true, '') $$, '22023', null, '판매 중지에는 사유가 필요하다');
select lives_ok($$ select public.admin_set_product_suspension(current_setting('t.p1')::uuid, true, '허위 경력 신고 접수') $$, '관리자가 판매를 중지한다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 0, '판매 중지된 상품은 고객에게 보이지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok($$ select public.provider_set_product_archived(current_setting('t.p1')::uuid, false) $$, '22023', null, '판매 중지된 상품은 메이트가 풀 수 없다');
select throws_ok($$ select public.provider_start_product_revision(current_setting('t.p1')::uuid) $$, '22023', null, '판매 중지된 상품은 수정본을 만들 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d', 'aal2');
select lives_ok($$ select public.admin_set_product_suspension(current_setting('t.p1')::uuid, false, '확인 완료') $$, '관리자가 중지를 해제한다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 1, '중지 해제 후 다시 보인다');
select pg_temp.logout();

savepoint s1;
delete from public.provider_business where user_id = :'a';
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 0, '사업자 확인이 없어지면 공개 상품도 숨겨진다');
select pg_temp.logout();
rollback to savepoint s1;
savepoint s2;
update public.provider_profiles set status = 'suspended' where user_id = :'a';
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 0, '메이트 활동이 중지되면 공개 상품도 숨겨진다');
select pg_temp.logout();
rollback to savepoint s2;

-- 새 심사 요청은 판매 자격이 있어야 한다
select pg_temp.login_as(:'a');
select set_config('t.v5', public.provider_start_product_revision(current_setting('t.p1')::uuid)::text, false);
select pg_temp.logout();
savepoint s3;
delete from public.provider_business where user_id = :'a';
select pg_temp.login_as(:'a');
select throws_ok($$ select public.provider_submit_product_version(current_setting('t.v5')::uuid) $$, '42501', null, '사업자 확인이 없으면 심사를 요청할 수 없다');
select pg_temp.logout();
rollback to savepoint s3;

-- 10. 탈퇴 정리: 진행 중인 수정본은 반려로 닫고 상품은 보관, 이력은 남긴다 -------------------------
update public.profiles set status = 'withdrawn' where id = :'a';
select is((select status from public.product_versions where id = current_setting('t.v5')::uuid), 'rejected', '탈퇴하면 진행 중인 수정본은 닫힌다');
select is((select status from public.products where id = current_setting('t.p1')::uuid), 'archived', '탈퇴하면 상품은 보관 처리된다');
select is((select count(*)::int from public.product_versions where product_id = current_setting('t.p1')::uuid), 4, '탈퇴해도 심사 이력(버전)은 남는다');
select pg_temp.login_anon();
select is((select count(*)::int from public.public_list_products()), 0, '탈퇴한 메이트의 상품은 고객에게 보이지 않는다');
select pg_temp.logout();

-- 11. 감사 기록 · 저장소 ------------------------------------------------------------------------------
select is((select count(*)::int from public.audit_logs where action = 'product_version.approve'), 2, '승인은 감사 기록에 남는다');
select is((select count(*)::int from public.audit_logs where action = 'product_version.reject'), 1, '반려는 감사 기록에 남는다');
select is((select count(*)::int from public.audit_logs where action = 'product_version.request_revision'), 1, '수정 요청은 감사 기록에 남는다');
select is((select count(*)::int from public.audit_logs where action in ('product.suspend', 'product.unsuspend')), 2, '판매 중지·해제는 감사 기록에 남는다');
select is((select (after ->> 'replaced_version_id')::uuid from public.audit_logs where action = 'product_version.approve' order by id desc limit 1), current_setting('t.v1')::uuid, '교체 승인은 대체된 버전을 기록한다');
select is((select public from storage.buckets where id = 'product-photos'), true, '상품 사진 저장소가 만들어져 있다');

select * from finish();
rollback;
