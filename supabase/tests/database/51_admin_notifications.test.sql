-- 운영팀 알림: 상품 심사 요청·분쟁 접수 시 관리자에게만 알림
-- 대상 함수: private.notify_admins (트리거 경유). 표 접근은 42·48번 시험에서 검증
begin;
\ir _helpers.psql
select plan(5);

select pg_temp.create_member('wa@test.local', 'ntfProv') as a \gset
select pg_temp.create_member('wc@test.local', 'ntfCust') as c \gset
select pg_temp.create_member('we@test.local', 'ntfAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '알림 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset

select is((select count(*)::int from public.notifications where kind = 'admin.product_submitted'), 0, '심사 요청 전에는 알림이 없다');
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'va'::uuid;
select is((select count(*)::int from public.notifications where kind = 'admin.product_submitted' and user_id = :'e'), 1, '심사 요청이 들어오면 관리자에게 알림이 간다');
select is((select count(*)::int from public.notifications where kind = 'admin.product_submitted' and user_id in (:'a', :'c')), 0, '관리자가 아닌 회원에게는 가지 않는다');
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', current_date - 1, '알림 상품', 'accepted', now());
insert into public.product_disputes (reservation_id, opened_by, opener_role, category, body)
select id, :'c', 'customer', 'quality', '진행이 약속과 달랐습니다 확인 부탁드려요' from public.product_reservations where customer_id = :'c';
select is((select count(*)::int from public.notifications where kind = 'admin.dispute_opened' and user_id = :'e'), 1, '분쟁이 접수되면 관리자에게 알림이 간다');
select is((select link from public.notifications where kind = 'admin.dispute_opened' and user_id = :'e'), '/admin/disputes', '알림은 운영 화면으로 연결된다');

select * from finish();
rollback;
