-- 사업자 활동 중지 시: 앞으로 있을 확정 예약의 고객과 운영팀에 알림, 지난 예약 고객은 제외
-- 대상 테이블: public.provider_profiles (기본 규칙은 40번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(4);

select pg_temp.create_member('sa4@test.local', 'susNProv') as a \gset
select pg_temp.create_member('sc4@test.local', 'susNCust') as c \gset
select pg_temp.create_member('sd4@test.local', 'susNCust2') as d \gset
select pg_temp.create_member('se4@test.local', 'susNAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '중지 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '중지 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'d', :'today'::date - 3, '중지 상품', 'accepted', now());

update public.provider_profiles set status = 'suspended' where user_id = :'a';
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.provider_suspended'), 1, '앞으로 예약이 있는 고객에게 알림이 간다');
select is((select count(*)::int from public.notifications where user_id = :'d' and kind = 'reservation.provider_suspended'), 0, '지난 예약 고객에게는 가지 않는다');
select is((select count(*)::int from public.notifications where user_id = :'e' and kind = 'admin.provider_suspended_with_reservations'), 1, '운영팀에도 알림이 간다');
update public.provider_profiles set status = 'approved' where user_id = :'a';
update public.provider_profiles set status = 'suspended' where user_id = :'a';
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.provider_suspended'), 2, '다시 중지되면 다시 알린다');

select * from finish();
rollback;
