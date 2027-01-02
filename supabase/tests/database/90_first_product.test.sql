-- 입점 지원서의 첫 상품 (D-084): 저장, 승인과 함께 공개, 모자라면 메이트만 승인, 예전 화면, 권한
begin;
\ir _helpers.psql
select plan(22);
select pg_temp.create_member('fa@test.local', 'firstA') as a \gset
select pg_temp.create_member('fb@test.local', 'firstB') as b \gset
select pg_temp.create_member('fc@test.local', 'firstC') as c \gset
select pg_temp.create_member('fd@test.local', 'firstAdmin') as d \gset
select pg_temp.grant_role_direct(:'d', 'admin');
create function pg_temp.save(u uuid, num text, cat text default 'emcee', title text default '결혼식 사회', price int default 300000, policy text default '행사 7일 전까지 무료 취소', file text default 'product-photos/%s/work-%s.jpg') returns uuid language sql as $$
  select public.save_mate_application(cat, '첫상품 메이트', E'결혼식 사회를 8년째 보고 있습니다.\n하객이 편안한 진행을 합니다.', array['서울', '경기'],
    array(select 'https://x.supabase.co/storage/v1/object/public/' || format(file, u, n) from generate_series(1, case when file like 'mate%' then 1 else 10 end) n), num, u || '/biz.pdf', true, '첫상품 스튜디오', '김대표', '서울 강남구 1', title, price, policy)
$$;
create function pg_temp.approve(u uuid) returns void language sql as $$
  select public.admin_check_business(id, 'individual', '첫상품 스튜디오', '김대표', '서울 강남구 1', true, true, true, true, '') from public.provider_applications where applicant_id = u;
  select public.admin_review_provider_application(id, 'approve', '') from public.provider_applications where applicant_id = u;
$$;

select pg_temp.login_as(:'a');
select throws_ok(format($$ select pg_temp.save(%L, '1000000009', price => -1) $$, :'a'), '22023', null, '음수 가격은 저장되지 않는다');
select throws_ok(format($$ select pg_temp.save(%L, '1000000009', title => repeat('가', 61)) $$, :'a'), '22023', null, '상품 이름은 60자까지');
select lives_ok(format($$ select pg_temp.save(%L, '1000000009') $$, :'a'), '첫 상품을 적어 저장한다');
select public.save_mate_application('emcee', '첫상품 메이트', E'결혼식 사회를 8년째 보고 있습니다.\n하객이 편안한 진행을 합니다.', array['서울', '경기'], (select work_urls from public.provider_applications where applicant_id = :'a'), '1000000009', :'a' || '/biz.pdf', true);
select is((select concat_ws('/', product_title, product_price, product_policy) from public.provider_applications where applicant_id = :'a'), '결혼식 사회/300000/행사 7일 전까지 무료 취소', '상품 칸을 보내지 않는 예전 화면으로 저장해도 지워지지 않는다');
select public.submit_provider_application();
select throws_ok(format($$ select private.open_first_product(%L) $$, :'a'), '42501', null, '메이트가 직접 상품을 공개할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.products where provider_id = :'a'), 0, '승인 전에는 상품이 없다');
select pg_temp.login_as(:'b');
select pg_temp.save(:'b', '1000000014', title => '', price => null, policy => '');
select public.submit_provider_application();
select pg_temp.logout();
select pg_temp.login_as(:'c');
select pg_temp.save(:'c', '1000000028', file => 'mate-videos/%s/work-%s.mp4');
select public.submit_provider_application();
select pg_temp.logout();

delete from public.notifications;
select pg_temp.login_as(:'d', 'aal2');
select lives_ok(format($$ select pg_temp.approve(%L) $$, :'a'), '한 번 승인한다');
select lives_ok(format($$ select pg_temp.approve(%L) $$, :'b'), '상품 칸이 비어 있어도 메이트는 승인된다');
select lives_ok(format($$ select pg_temp.approve(%L) $$, :'c'), '사진 없이 영상만 있어도 메이트는 승인된다');
select pg_temp.logout();
select is((select concat_ws('/', p.category_slug, p.status, v.status, v.title, v.starting_price, v.cancellation_policy) from public.products p join public.product_versions v on v.id = p.published_version_id where p.provider_id = :'a'),
  'emcee/active/approved/결혼식 사회/300000/행사 7일 전까지 무료 취소', '첫 상품이 함께 공개된다');
select is((select summary || '|' || regions::text || '|' || event_type_slug from public.product_versions v join public.products p on p.id = v.product_id where p.provider_id = :'a'), '결혼식 사회를 8년째 보고 있습니다.|{서울,경기}|wedding', '소개 첫 문장, 지역, 행사를 지원서에서 가져온다');
select is((select count(*) || '/' || min(storage_path) from public.product_version_photos f join public.product_versions v on v.id = f.version_id join public.products p on p.id = v.product_id where p.provider_id = :'a' and f.position = 0), '1/' || :'a' || '/work-1.jpg', '첫 사진이 대표 사진이다');
select is((select count(*)::int from public.product_version_photos f join public.product_versions v on v.id = f.version_id join public.products p on p.id = v.product_id where p.provider_id = :'a'), 8, '상품 사진은 8장까지');
select is((select count(*)::int from public.products where provider_id in (:'b', :'c')), 0, '칸이나 사진이 모자라면 상품은 만들지 않는다');
select is((select link from public.notifications where user_id = :'a' and kind = 'provider.approved'), '/provider/schedule', '상품까지 공개되면 날짜 열기로 안내한다');
select is((select link from public.notifications where user_id = :'b' and kind = 'provider.approved'), '/provider/products', '상품이 없으면 상품 올리기로 안내한다');
select is((select count(*)::int from public.notifications where kind = 'admin.product_submitted'), 0, '운영팀에 상품 심사 알림이 또 가지 않는다');
select is((select count(*)::int from public.audit_logs where action = 'product_version.approve' and actor_id = :'d'), 1, '누가 공개했는지 기록이 남는다');
select pg_temp.login_anon();
select ok((select (x ->> 'has_product')::boolean from jsonb_array_elements(public.public_list_providers('emcee')) x where (x ->> 'starting_price')::int = 300000), '목록에 가격과 함께 나온다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select public.provider_create_product('emcee') as p \gset
select pg_temp.logout();
select id as v from public.product_versions where product_id = :'p' \gset
select pg_temp.login_as(:'b');
select public.provider_save_product_version(:'v', '직접 만든 상품', '직접 만든 상품입니다', '직접 만든 상품의 자세한 설명입니다. 20자를 넘깁니다.', 'wedding', '{서울}', 1000, '', '{}', '행사 7일 전까지 무료 취소', '[]', jsonb_build_array(jsonb_build_object('path', :'b' || '/a.jpg')));
select lives_ok(format($$ select public.provider_submit_product_version(%L) $$, :'v'), '메이트가 직접 만든 상품은 지금처럼 심사를 요청한다');
select pg_temp.logout();
select ok((select count(*) from public.notifications where kind = 'admin.product_submitted') > 0, '직접 요청한 심사는 운영팀에 알린다');
select is((select count(*)::int from pg_proc where proname = 'save_mate_application'), 1, '저장 기능은 하나만 남는다');

select * from finish();
rollback;
