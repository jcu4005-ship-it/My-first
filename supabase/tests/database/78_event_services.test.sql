-- 행사별 필요한 직군: 웨딩에는 DJ가 없고 파티에는 있다. 목록 거르기, 관리자만 고치기
-- 대상: public.event_services
begin;
\ir _helpers.psql
select plan(35);

create or replace function pg_temp.mate(p_user uuid, p_cat text, p_name text, p_number text, p_admin uuid, p_slug text) returns void language sql as $$
  insert into public.provider_profiles (user_id, category_slug, display_name, slug) values (p_user, p_cat, p_name, p_slug);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', p_number, p_name, p_name, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_admin);
$$;
create or replace function pg_temp.publish(p_provider uuid, p_cat text, p_title text, p_event text) returns text language plpgsql as $$
declare v_p uuid; v_v uuid; v_slug text;
begin
  insert into public.products (provider_id, category_slug) values (p_provider, p_cat) returning id, slug into v_p, v_slug;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
  values (v_p, 1, p_title, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', p_event, '{서울}', 300000, '행사 7일 전까지 취소 가능') returning id into v_v;
  update public.product_versions set status = 'submitted', submitted_at = now() where id = v_v;
  update public.product_versions set status = 'approved', reviewed_at = now() where id = v_v;
  update public.products set published_version_id = v_v where id = v_p;
  return v_slug;
end;
$$;
create or replace function pg_temp.products(p_event text, p_cat text default null) returns text[] language sql as $$
  select coalesce(array_agg(r.title order by r.title), '{}') from public.public_search_products(p_event_type => p_event, p_category => p_cat) r
$$;
create or replace function pg_temp.mates(p_event text) returns text[] language sql as $$
  select coalesce(array_agg(x ->> 'name' order by x ->> 'name'), '{}') from jsonb_array_elements(public.public_list_providers(p_event_type => p_event)) x
$$;
select pg_temp.create_member('es1@test.local', 'esHost') as h \gset
select pg_temp.create_member('es2@test.local', 'esDj') as d \gset
select pg_temp.create_member('es3@test.local', 'esAdmin') as a \gset
select pg_temp.grant_role_direct(:'a', 'admin');
select pg_temp.mate(:'h', 'emcee', '박사회', '1000000009', :'a', 'es-h');
select pg_temp.mate(:'d', 'dj', '김디제이', '1000000014', :'a', 'es-d');

-- 1. 분류
select ok('emcee' = any (private.event_service_slugs('wedding')), '웨딩에는 사회자가 있다');
select ok(not 'dj' = any (private.event_service_slugs('wedding')), '웨딩에는 DJ가 없다');
select ok('dj' = any (private.event_service_slugs('party')), 'DJ는 파티·모임에 있다');
select ok('performance' = any (private.event_service_slugs('corporate')), '한 직군이 여러 행사에 들어갈 수 있다');
select is(private.event_service_slugs('birthday'), private.event_service_slugs('celebration'), '세부 행사는 따로 적지 않으면 상위 행사를 따른다');
select is((select count(*)::int from public.event_types e where e.parent_slug is null and e.status <> 'hidden' and cardinality(private.event_service_slugs(e.slug)) = 0), 0, '6개 행사 모두 직군이 정해져 있다');
select is((select count(*)::int from public.provider_categories c where c.parent_slug is not null and c.status = 'open' and not exists (select 1 from public.event_services l where l.service_slug = c.slug)), 0, '어느 행사에도 없는 직군은 없다');

select is((select max(cardinality(private.event_service_slugs(e.slug))) from public.event_types e), 14, '한 행사에서 고를 직군은 14개를 넘지 않는다');
select is((select count(*)::int from public.provider_categories where parent_slug is not null and status = 'open'), 30, '세부 직군은 30개로 합쳤다');
select is((private.event_service_slugs('wedding'))[1], 'wedding_hall', '정한 순서대로 보여 준다');
select is((select count(*)::int from public.provider_categories where slug in ('hair', 'studio', 'lighting', 'printing') and status = 'hidden'), 4, '합쳐진 옛 직군은 지우지 않고 숨긴다');

-- 2. 상품 목록
select pg_temp.publish(:'h', 'emcee', '가 사회 웨딩', 'wedding') as p1 \gset
select pg_temp.publish(:'h', 'emcee', '나 사회 행사 미정', null) as p2 \gset
select pg_temp.publish(:'d', 'dj', '다 디제이 웨딩', 'wedding') as p3 \gset
select pg_temp.publish(:'d', 'dj', '라 디제이 파티', 'party') as p4 \gset
select pg_temp.login_anon();
select is(pg_temp.products('wedding'), array['가 사회 웨딩', '나 사회 행사 미정'], '웨딩에서는 DJ 상품이 빠지고, 행사를 안 적은 사회자 상품은 나온다');
select is(pg_temp.products('party'), array['나 사회 행사 미정', '라 디제이 파티'], '파티에서는 파티용 DJ 상품이 나온다');
select is(pg_temp.products('wedding', 'dj'), '{}', '웨딩에서 DJ를 골라도 나오지 않는다');
select is(cardinality(pg_temp.products(null)), 4, '행사를 고르지 않으면 모두 나온다');

-- 3. 메이트 목록
select is(pg_temp.mates('wedding'), array['박사회'], '웨딩에서는 DJ 메이트가 빠진다');
select is(pg_temp.mates('party'), array['김디제이', '박사회'], '파티에서는 DJ 메이트가 나온다');
select is(cardinality(pg_temp.mates(null)), 2, '행사를 고르지 않으면 모두 나온다');
select is(pg_temp.mates('bad slug;'), '{}', '허용되지 않는 행사 형식은 빈 목록');
select pg_temp.logout();
insert into public.provider_event_types (user_id, event_slug) values (:'h', 'wedding');
select is(pg_temp.mates('party'), array['김디제이'], '활동 행사를 정한 메이트는 그 행사에서만 나온다');
select is(pg_temp.mates('wedding'), array['박사회'], '정한 행사에는 계속 나온다');

-- 4. 분류표
select ok(public.public_category_tree() -> 'event_services' -> 'party' ? 'dj', '분류표에 행사별 직군이 함께 온다');
select ok(not (public.public_category_tree() -> 'event_services' -> 'wedding' ? 'dj'), '분류표의 웨딩에도 DJ가 없다');

-- 5. 권한
select pg_temp.login_anon();
select throws_ok($$ select * from public.event_services $$, '42501', null, '비로그인은 표를 직접 읽을 수 없다');
select throws_ok($$ select public.admin_set_event_services('wedding', '{dj}') $$, '42501', null, '비로그인은 고칠 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'h');
select throws_ok($$ insert into public.event_services values ('wedding', 'dj') $$, '42501', null, '회원은 표에 직접 쓸 수 없다');
select throws_ok($$ select public.admin_set_event_services('wedding', '{dj}') $$, '42501', null, '메이트는 고칠 수 없다');
select pg_temp.logout();

-- 6. 관리자
select pg_temp.login_as(:'a', 'aal2');
select throws_ok($$ select public.admin_set_event_services('nothing', '{dj}') $$, 'P0002', null, '없는 행사는 고칠 수 없다');
select throws_ok($$ select public.admin_set_event_services('wedding', '{media}') $$, '22023', null, '상위 직군은 고를 수 없다');
select throws_ok($$ select public.admin_set_event_services('wedding', '{zzz}') $$, '22023', null, '없는 직군은 고를 수 없다');
select is(public.admin_set_event_services('wedding', '{emcee,dj,dj}'), 2, '관리자는 행사에 필요한 직군을 고친다 (겹치면 하나로)');
select pg_temp.logout();
select is(pg_temp.products('wedding'), array['가 사회 웨딩', '나 사회 행사 미정', '다 디제이 웨딩'], '고치면 목록이 바로 바뀐다');
select is((select count(*)::int from public.audit_logs where action = 'category.event_services'), 1, '누가 무엇을 바꿨는지 남는다');
select is((select count(*)::int from public.products), 4, '직군을 꺼도 상품은 지워지지 않는다');
select is((select count(*)::int from public.provider_services where category_slug = 'dj'), 1, '메이트의 직군도 그대로다');
select * from finish();
rollback;
