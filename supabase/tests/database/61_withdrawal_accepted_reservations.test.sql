-- 탈퇴 시 앞으로 있을 확정 예약 정리: 취소·상대방 알림·날짜 다시 열림, 지난 예약은 유지
-- 대상 테이블: public.product_reservations (기본 규칙은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(9);

select pg_temp.create_member('xa@test.local', 'wdProv') as a \gset
select pg_temp.create_member('xc@test.local', 'wdCust') as c \gset
select pg_temp.create_member('xd@test.local', 'wdCust2') as d \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '탈퇴 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '미래 확정', 'accepted', now()),
 (:'pa', :'va', :'a', :'c', :'today'::date - 3, '지난 확정', 'accepted', now()),
 (:'pa', :'va', :'a', :'d', :'today'::date + 20, '다른 고객 확정', 'accepted', now());
insert into public.product_availability (product_id, day, state) values (:'pa', :'today'::date + 10, 'closed'), (:'pa', :'today'::date + 20, 'closed');

update public.profiles set status = 'withdrawn' where id = :'c';
select is((select status from public.product_reservations where product_title = '미래 확정'), 'cancelled', '탈퇴한 고객의 앞으로 있을 확정 예약은 취소된다');
select is((select status from public.product_reservations where product_title = '지난 확정'), 'accepted', '이미 지난 예약은 그대로 둔다');
select is((select status from public.product_reservations where product_title = '다른 고객 확정'), 'accepted', '다른 고객의 예약은 영향 없다');
select is((select state from public.product_availability where product_id = :'pa'::uuid and day = :'today'::date + 10), 'open', '취소된 날짜는 다시 열린다');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.cancelled_by_withdrawal'), 1, '사업자에게 알림이 간다');

update public.profiles set status = 'withdrawn' where id = :'a';
select is((select status from public.product_reservations where product_title = '다른 고객 확정'), 'cancelled', '탈퇴한 사업자의 확정 예약도 취소된다');
select is((select provider_note from public.product_reservations where product_title = '다른 고객 확정'), '사업자가 탈퇴해 예약이 취소되었어요', '사유가 남는다');
select is((select count(*)::int from public.notifications where user_id = :'d' and kind = 'reservation.cancelled_by_withdrawal'), 1, '고객에게 알림이 간다');
select is((select status from public.product_reservations where product_title = '지난 확정'), 'accepted', '지난 예약은 여전히 그대로다');

select * from finish();
rollback;
