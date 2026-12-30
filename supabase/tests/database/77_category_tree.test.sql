-- 카테고리 2단계와 다중 연결: 행사 6개(웨딩만 열림), 상위 직군 12개, 메이트·상품의 여러 직군·행사, 관리자 관리
-- 대상: public.event_types, public.provider_categories, public.provider_services, public.provider_event_types, public.product_version_services, public.product_version_events
begin;
\ir _helpers.psql
select plan(95);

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
select pg_temp.create_member('ca1@test.local', 'ctA') as a \gset
select pg_temp.create_member('cb1@test.local', 'ctB') as b \gset
select pg_temp.create_member('cc1@test.local', 'ctC') as c \gset
select pg_temp.create_member('cn1@test.local', 'ctNew') as n \gset
select pg_temp.create_member('ce1@test.local', 'ctAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e', 'ct-a');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e', 'ct-b');
select pg_temp.publish(:'a', 'emcee', '사회 상품', 300000) as sa \gset
select pg_temp.publish(:'b', 'singer', '축가 상품', 500000) as sb \gset
select id::text as pa, published_version_id::text as va from public.products where slug = :'sa' \gset
select ((now() at time zone 'Asia/Seoul')::date + 10)::text as day \gset

-- 1. 분류표 ---------------------------------------------------------------------------------
select is((select count(*)::int from public.event_types where parent_slug is null and status <> 'hidden'), 6, '최상위 행사는 6개다');
select is((select array_agg(slug) from public.event_types where status = 'open'), '{wedding}', '처음에는 웨딩만 열려 있다');
select is((select count(*)::int from public.event_types where parent_slug is null and status = 'coming_soon'), 5, '나머지 5개는 준비 중이다');
select is((select count(*)::int from public.provider_categories where parent_slug is null), 12, '상위 직군은 12개다');
select is((select count(*)::int from public.provider_categories g where parent_slug is null and not exists (select 1 from public.provider_categories c where c.parent_slug = g.slug and c.status = 'open')), 0, '모든 상위 직군에 열린 세부 직군이 있다');
select is((select count(*)::int from public.provider_categories where slug in ('emcee','singer','photo_video','planner','studio','decoration','performance','mc','event_planner','sound_light','party','etc') and parent_slug is not null), 12, '기존 분야 12개가 그대로 남아 상위 직군에 묶였다');
select is((select count(*)::int from public.event_types where slug in ('wedding','birthday','corporate','other')), 4, '기존 행사 4개가 그대로 남았다');
select throws_ok($$ insert into public.provider_categories (slug, name, parent_slug) values ('too_deep', '세 단계', 'emcee') $$, '22023', null, '3단계 카테고리는 만들 수 없다');
select throws_ok($$ update public.provider_categories set parent_slug = 'media' where slug = 'planning' $$, '22023', null, '하위가 있는 상위 직군은 다른 직군 밑으로 옮길 수 없다');
select throws_ok($$ delete from public.provider_categories where slug = 'etc' $$, null, null, '직군은 지울 수 없다');
select throws_ok($$ delete from public.event_types where slug = 'other' $$, null, null, '행사는 지울 수 없다');
select pg_temp.login_anon();
select is(jsonb_array_length(public.public_category_tree() -> 'services') >= 41, true, '비로그인도 분류표를 읽는다');
select is((select count(*)::int from jsonb_array_elements(public.public_category_tree() -> 'services') s where s ->> 'status' = 'hidden'), 0, '아무도 쓰지 않는 숨긴 직군은 알려 주지 않는다');
select throws_ok($$ select * from public.provider_services $$, '42501', null, '비로그인은 메이트 직군 표를 직접 볼 수 없다');
select throws_ok($$ select * from public.provider_event_types $$, '42501', null, '비로그인은 활동 행사 표를 직접 볼 수 없다');
select throws_ok($$ select * from public.product_version_services $$, '42501', null, '비로그인은 상품 직군 표를 직접 볼 수 없다');
select throws_ok($$ select * from public.product_version_events $$, '42501', null, '비로그인은 상품 행사 표를 직접 볼 수 없다');
select throws_ok($$ select public.admin_category_tree() $$, '42501', null, '비로그인은 관리자 분류표를 볼 수 없다');
select throws_ok($$ select private.service_family('media') $$, '42501', null, '내부 함수는 직접 부를 수 없다');
select pg_temp.logout();

-- 2. 자동 연결·기존 값 유지 --------------------------------------------------------------------
select is((select array_agg(category_slug) from public.provider_services where user_id = :'a'::uuid), '{emcee}', '대표 직군은 연결 표에 저절로 들어간다');
select is((select array_agg(event_slug) from public.product_version_events where version_id = :'va'::uuid), '{wedding}', '대표 행사는 연결 표에 저절로 들어간다');
select is((select array_agg(category_slug) from public.product_version_services where version_id = :'va'::uuid), '{emcee}', '상품의 대표 직군도 저절로 들어간다');
select throws_ok(format($$ insert into public.product_version_services values (%L, 'dj') $$, :'va'), '22023', null, '승인된 상품의 직군은 몰래 바꿀 수 없다');
select throws_ok(format($$ delete from public.product_version_events where version_id = %L $$, :'va'), '22023', null, '승인된 상품의 행사도 몰래 바꿀 수 없다');

-- 3. 입점: 여러 직군·행사 ----------------------------------------------------------------------
select pg_temp.login_as(:'n');
select throws_ok($$ select public.save_provider_application('media', '새메이트', '', '', '', '{}', '{}', '', '', '', '', true) $$, '22023', '지원 분야를 확인해 주세요', '상위 직군은 대표 직군으로 고를 수 없다');
select throws_ok($$ select public.save_provider_application('photo_video', '새메이트', '', '', '', '{}', '{}', '', '', '', '', true) $$, '22023', '지원 분야를 확인해 주세요', '숨긴 옛 직군은 새로 고를 수 없다');
select throws_ok($$ select public.save_provider_application('photographer', '새메이트', '', '', '', '{}', '{}', '', '', '', '', true, '{no_such}', '{wedding}') $$, '22023', null, '없는 직군은 고를 수 없다');
select throws_ok($$ select public.save_provider_application('photographer', '새메이트', '', '', '', '{}', '{}', '', '', '', '', true, '{}', '{other}') $$, '22023', null, '숨긴 행사는 고를 수 없다');
select throws_ok($$ select public.save_provider_application('photographer', '새메이트', '', '', '', '{}', '{}', '', '', '', '', true, '{videographer,video_editor,content_creator,emcee,dj,florist,model,guide,sound,hair}', '{}') $$, '22023', '직군은 최대 10개까지 고를 수 있어요', '직군은 10개를 넘길 수 없다');
select lives_ok($$ select public.save_provider_application('photographer', '새메이트', '단정한 사진을 찍어요', '스무 자가 넘는 자기소개를 여기에 충분히 적었습니다.', '스무 자가 넘는 경력을 여기에 충분히 적었습니다 정말로.', '{서울}', '{}', 'https://example.com/p', '', '', '스무 자가 넘는 서비스 소개를 여기에 충분히 적었습니다.', true, '{videographer, videographer}', '{wedding,brand}') $$, '여러 직군과 준비 중인 행사까지 고를 수 있다');
select is((select service_slugs from public.provider_applications where applicant_id = :'n'::uuid), '{photographer,videographer}', '대표 직군이 함께 들어가고 중복은 하나로 합친다');
select lives_ok($$ select public.save_provider_application('photographer', '새메이트', '단정한 사진을 찍어요', '스무 자가 넘는 자기소개를 여기에 충분히 적었습니다.', '스무 자가 넘는 경력을 여기에 충분히 적었습니다 정말로.', '{서울}', '{}', 'https://example.com/p', '', '', '스무 자가 넘는 서비스 소개를 여기에 충분히 적었습니다.', true) $$, '예전 방식(직군 목록 없이)으로도 저장된다');
select is((select event_slugs from public.provider_applications where applicant_id = :'n'::uuid), '{brand,wedding}', '목록 없이 저장하면 고른 행사는 그대로 남는다');
select public.save_provider_application('photographer', '새메이트', '단정한 사진을 찍어요', '스무 자가 넘는 자기소개를 여기에 충분히 적었습니다.', '스무 자가 넘는 경력을 여기에 충분히 적었습니다 정말로.', '{서울}', '{}', 'https://example.com/p', '', '', '스무 자가 넘는 서비스 소개를 여기에 충분히 적었습니다.', true, '{videographer}', '{wedding,brand}');
select public.save_provider_business('individual', '1000000028', '새상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', :'n' || '/biz.pdf');
select pg_temp.logout();
insert into storage.objects (bucket_id, name, owner_id) values ('business-docs', :'n' || '/biz.pdf', :'n') on conflict do nothing;
select pg_temp.login_as(:'n');
select lives_ok($$ select public.submit_provider_application() $$, '지원서를 제출한다');
select pg_temp.logout();
select id::text as app from public.provider_applications where applicant_id = :'n'::uuid \gset
select pg_temp.login_as(:'e', 'aal2');
select public.admin_record_business_check(:'app', true, true, true, true, '확인했습니다');
select lives_ok(format($$ select public.admin_review_provider_application(%L, 'approve', '') $$, :'app'), '승인한다');
select is((public.admin_provider_categories(:'n') -> 'services')::text, '["photographer", "videographer"]', '승인하면 고른 직군이 모두 연결된다');
select is((public.admin_provider_categories(:'n') -> 'events')::text, '["brand", "wedding"]', '승인하면 고른 행사가 모두 연결된다');

-- 4. 관리자가 메이트 분류 고치기 -----------------------------------------------------------------
select lives_ok(format($$ select public.admin_set_provider_categories(%L, '{performer,dj}', '{wedding,corporate}') $$, :'a'), '관리자는 메이트의 직군과 행사를 고친다');
select is((public.admin_provider_categories(:'a') -> 'services')::text, '["dj", "emcee", "performer"]', '대표 직군은 빼도 남는다');
select throws_ok(format($$ select public.admin_set_provider_categories(%L, '{media}', '{wedding}') $$, :'a'), '22023', null, '상위 직군은 연결할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action = 'provider.categories' and target_id = :'a'::uuid), 1, '고친 기록이 남는다');
select is((select count(*)::int from public.notifications where user_id = :'a'::uuid and kind = 'provider.categories_changed'), 1, '메이트에게 알린다');
select pg_temp.login_as(:'e');
select throws_ok(format($$ select public.admin_set_provider_categories(%L, '{dj}', '{wedding}') $$, :'a'), '42501', null, '2단계 인증 없는 관리자는 고칠 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.admin_set_provider_categories(%L, '{dj,sound}', '{wedding}') $$, :'a'), '42501', null, '메이트는 자기 직군을 스스로 바꿀 수 없다');
select throws_ok(format($$ insert into public.provider_services values (%L, 'sound') $$, :'a'), '42501', null, '표에 직접 넣을 수도 없다');

-- 5. 메이트가 활동 행사 고치기 -------------------------------------------------------------------
select is(public.provider_set_event_types('{wedding,party}'), 2, '메이트는 활동 행사를 스스로 고친다');
select throws_ok($$ select public.provider_set_event_types('{}') $$, '22023', null, '하나는 골라야 한다');
select throws_ok($$ select public.provider_set_event_types('{nope}') $$, '22023', null, '없는 행사는 고를 수 없다');
select is((public.my_provider_categories() -> 'events')::text, '["wedding", "party"]', '내 행사를 순서대로 돌려준다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select public.provider_set_event_types('{wedding}') $$, '42501', null, '메이트가 아니면 바꿀 수 없다');
select pg_temp.logout();

-- 6. 상품의 여러 직군·행사 ----------------------------------------------------------------------
select pg_temp.login_as(:'a');
select throws_ok($$ select public.provider_create_product('singer') $$, '22023', '승인받은 직군으로만 상품을 만들 수 있어요', '승인받지 않은 직군으로는 상품을 만들 수 없다');
select lives_ok($$ select public.provider_create_product() $$, '직군을 고르지 않으면 대표 직군으로 만든다');
select public.provider_create_product('dj') as np \gset
select pg_temp.logout();
select is((select category_slug from public.products where id = :'np'::uuid), 'dj', '고른 직군이 상품의 대표 직군이 된다');
select id::text as nv from public.product_versions where product_id = :'np'::uuid \gset
create or replace function pg_temp.save(p_v text, p_services text[], p_events text[]) returns void language sql as $$
  select public.provider_save_product_version(p_version_id => p_v::uuid, p_title => '디제잉과 사회', p_summary => '한 번에 맡기는 진행', p_description => '디제잉과 사회를 함께 맡아 처음부터 끝까지 진행합니다.', p_event_type => null, p_regions => '{서울}',
    p_starting_price => 700000, p_price_note => '', p_inclusions => '{}', p_cancellation_policy => '행사 7일 전까지 무료 취소', p_options => '[]'::jsonb, p_photos => '[]'::jsonb, p_services => p_services, p_events => p_events);
$$;
select pg_temp.login_as(:'a');
select throws_ok(format($$ select pg_temp.save(%L, '{singer}', '{wedding}') $$, :'nv'), '22023', '승인받은 직군만 고를 수 있어요', '승인받지 않은 직군은 상품에 넣을 수 없다');
select throws_ok(format($$ select pg_temp.save(%L, '{}', '{other}') $$, :'nv'), '22023', null, '숨긴 행사는 상품에 넣을 수 없다');
select lives_ok(format($$ select pg_temp.save(%L, '{emcee}', '{party,wedding}') $$, :'nv'), '여러 직군과 여러 행사를 넣는다');
select pg_temp.logout();
select is((select event_type_slug from public.product_versions where id = :'nv'::uuid), 'wedding', '대표 행사는 앞 순서 행사로 정해진다');
select is((select array_agg(category_slug order by category_slug) from public.product_version_services where version_id = :'nv'::uuid), '{dj,emcee}', '대표 직군이 함께 들어간다');
select is((select array_agg(event_slug order by event_slug) from public.product_version_events where version_id = :'nv'::uuid), '{party,wedding}', '행사 두 개가 연결된다');
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'nv'::uuid;
select pg_temp.login_as(:'a');
select throws_ok(format($$ select pg_temp.save(%L, '{}', '{wedding}') $$, :'nv'), null, null, '심사 중에는 카테고리를 바꿀 수 없다');
select pg_temp.logout();
update public.product_versions set status = 'approved', reviewed_at = now() where id = :'nv'::uuid;
update public.products set published_version_id = :'nv'::uuid where id = :'np'::uuid;
select slug as ns from public.products where id = :'np'::uuid \gset
insert into public.product_availability (product_id, day, state) values (:'np'::uuid, :'day'::date, 'open');
select pg_temp.login_as(:'a');
select lives_ok(format($$ select public.provider_start_product_revision(%L) $$, :'np'), '수정본을 만든다');
select pg_temp.logout();
select is((select count(*)::int from public.product_version_services l join public.product_versions v on v.id = l.version_id where v.product_id = :'np'::uuid and v.status = 'draft'), 2, '수정본이 직군을 이어받는다');
select is((select count(*)::int from public.product_version_events l join public.product_versions v on v.id = l.version_id where v.product_id = :'np'::uuid and v.status = 'draft'), 2, '수정본이 행사를 이어받는다');

-- 7. 고객이 찾기 ------------------------------------------------------------------------------
select pg_temp.login_anon();
create or replace function pg_temp.found(p_cat text, p_event text) returns text[] language sql as $$
  select coalesce(array_agg(x ->> 'slug'), '{}') from (select to_jsonb(r) as x from public.public_search_products(p_category => p_cat, p_event_type => p_event) r) t
$$;
select ok(:'ns' = any (pg_temp.found('emcee', null)) and :'sa' = any (pg_temp.found('emcee', null)), '함께 고른 직군으로도 상품을 찾는다');
select ok(:'ns' = any (pg_temp.found('entertainment', null)) and :'sb' = any (pg_temp.found('entertainment', null)) and not :'sa' = any (pg_temp.found('entertainment', null)), '상위 직군으로 찾으면 세부 직군이 모두 나온다');
select ok(:'ns' = any (pg_temp.found(null, 'wedding')), '여러 행사 상품은 웨딩에서도 나온다');
select is(pg_temp.found('media', null), '{}', '맞는 상품이 없으면 비어 있다');
select ok((select count(*) from jsonb_array_elements(public.public_list_providers(p_category => 'entertainment')) x where x ->> 'slug' = 'ct-a') = 1, '메이트도 함께 하는 직군으로 찾는다');
select is(public.public_get_provider('ct-a') -> 'services' ->> 0, '사회자', '프로필에 대표 직군이 먼저 나온다');
select is(jsonb_array_length(public.public_get_product(:'ns') -> 'services'), 2, '상품 상세에 직군 두 개가 나온다');
select is((select count(*)::int from public.list_event_types()), 1, '고객이 고를 수 있는 행사는 열린 것뿐이다');

-- 8. 행사 구성 --------------------------------------------------------------------------------
select is((select c -> 'covers' from jsonb_array_elements(public.public_plan_candidates('wedding', :'day'::date, '서울', '{dj,emcee}')) c where c ->> 'slug' = :'ns'), '["dj", "emcee"]', '여러 직군 상품은 두 자리를 함께 채운다');
select is((select c -> 'covers' from jsonb_array_elements(public.public_plan_candidates('wedding', :'day'::date, '서울', '{emcee,singer}')) c where c ->> 'slug' = :'sa'), '["emcee"]', '한 직군 상품은 예전과 같이 한 자리를 채운다');
select pg_temp.logout();
insert into public.product_team_members (product_id, member_id, status) values (:'pa'::uuid, :'b'::uuid, 'accepted');
select pg_temp.login_anon();
select is((select c -> 'covers' from jsonb_array_elements(public.public_plan_candidates('wedding', :'day'::date, '서울', '{emcee,singer}')) c where c ->> 'slug' = :'sa'), '["emcee", "singer"]', '팀 상품은 팀원의 직군까지 채운다');
select is((select count(*)::int from jsonb_array_elements(public.public_plan_candidates('wedding', :'day'::date, '서울', '{emcee,dj}')) c where c ->> 'slug' = :'sa'), 0, '필요 없는 팀원이 낀 상품은 추천하지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_save_event_plan('party', %L, '서울', '{emcee}', '[]') $$, :'day'), '22023', '행사 종류를 골라 주세요', '준비 중인 행사로는 구성을 저장할 수 없다');
select pg_temp.logout();

-- 9. 관리자 카테고리 관리 ------------------------------------------------------------------------
select pg_temp.login_as(:'a');
select throws_ok($$ select public.admin_upsert_category('event', 'party', null, '파티', '', '', '', null, 1, 'open') $$, '42501', null, '메이트는 카테고리를 바꿀 수 없다');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('category-images', 'event/party/cover-12345678.jpg') $$, '42501', null, '메이트는 카테고리 사진을 올릴 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('category-images', 'event/party/cover-12345678.jpg') $$, '관리자는 카테고리 사진을 올린다');
select lives_ok($$ select public.admin_upsert_category('event', 'party', null, '파티·모임', 'PARTY', '설명', 'party', 'event/party/cover-12345678.jpg', 40, 'open') $$, '관리자는 행사를 열 수 있다');
select is((select count(*)::int from public.list_event_types()), 2, '열면 바로 고객이 고를 수 있다');
select lives_ok($$ select public.admin_upsert_category('event', 'party', null, '파티·모임', 'PARTY', '설명', 'party', null, 40, 'coming_soon') $$, '다시 준비 중으로 닫을 수 있다');
select lives_ok($$ select public.admin_upsert_category('service', 'balloon', 'styling', '풍선 장식', 'BALLOON', '', 'flower', null, 50, 'open', '', true) $$, '새 세부 직군을 추가한다');
select throws_ok($$ select public.admin_upsert_category('service', 'balloon', 'styling', '풍선 장식', '', '', '', null, 50, 'open', '', true) $$, '22023', '이미 쓰는 주소 이름이에요', '같은 주소 이름으로 덮어쓸 수 없다');
select throws_ok($$ select public.admin_upsert_category('service', 'ghost', null, '없는 직군', '', '', '', null, 50, 'open') $$, 'P0002', null, '없는 카테고리는 고칠 수 없다');
select throws_ok($$ select public.admin_upsert_category('service', 'ghost', 'nowhere', '새 직군', '', '', '', null, 50, 'open', '', true) $$, '22023', '상위 카테고리를 찾을 수 없습니다', '없는 상위 밑에는 만들 수 없다');
select throws_ok($$ select public.admin_upsert_category('event', 'party', null, '파티', '', '', '', 'https://evil.example/x.jpg', 1, 'open') $$, '22023', null, '바깥 주소 사진은 쓸 수 없다');
select throws_ok($$ select public.admin_upsert_category('service', 'emcee', null, '사회자', '', '', '', null, 10, 'open') $$, '22023', null, '메이트가 쓰는 세부 직군은 상위로 올릴 수 없다');
select lives_ok($$ select public.admin_upsert_category('service', 'entertainment', null, '공연·엔터테인먼트', '', '', 'music', null, 30, 'hidden') $$, '상위 직군을 숨긴다');
select is((select s ->> 'status' from jsonb_array_elements(public.public_category_tree() -> 'services') s where s ->> 'slug' = 'singer'), 'hidden', '상위를 숨기면 하위도 숨긴 것으로 본다');
select ok((public.admin_category_tree() -> 'services') @> '[{"slug":"singer","mate_count":1}]', '숨겨도 메이트는 지워지지 않는다');
select lives_ok($$ select public.admin_save_category('mc', '행사 MC', '', 80, true) $$, '예전 관리자 화면의 저장도 그대로 된다');
select is((select status from public.provider_categories where slug = 'mc'), 'open', '예전 방식의 공개 표시가 새 상태로 옮겨진다');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action = 'category.save'), 5, '카테고리를 바꾼 기록이 남는다');
select pg_temp.login_anon();
select ok(public.public_get_product(:'sb') is not null, '직군을 숨겨도 이미 공개된 상품은 보인다');
select pg_temp.logout();

select * from finish();
rollback;
