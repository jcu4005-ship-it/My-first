-- 행사 전날 알림: 내일 확정 예약만, 고객·사업자 각 1회, 중복 발송 없음
-- 대상 테이블: public.reservation_reminders
begin;
\ir _helpers.psql
select plan(7);

select pg_temp.create_member('ra@test.local', 'remProv') as a \gset
select pg_temp.create_member('rc@test.local', 'remCust') as c \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '알림 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 1, '내일 확정', 'accepted'),
 (:'pa', :'va', :'a', :'c', :'today'::date + 2, '모레 확정', 'accepted'),
 (:'pa', :'va', :'a', :'c', :'today'::date + 3, '내일 아님', 'requested');
update public.product_reservations set status = 'requested' where false;

select is(private.send_event_reminders(), 1, '내일 확정 예약 1건만 알린다');
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.reminder'), 1, '고객에게 1건');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.reminder'), 1, '사업자에게 1건');
select is(private.send_event_reminders(), 0, '다시 실행해도 중복 발송하지 않는다');
select is((select count(*)::int from public.notifications where kind = 'reservation.reminder'), 2, '알림 총수가 늘지 않는다');
select is((select count(*)::int from public.reservation_reminders), 1, '발송 기록이 남는다');
select ok(not exists (select 1 from public.notifications n where n.kind = 'reservation.reminder' and n.body like '%모레%'), '내일이 아닌 예약은 알리지 않는다');

select * from finish();
rollback;
