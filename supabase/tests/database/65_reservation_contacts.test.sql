-- 연락처 교환: 확정 예약의 당사자끼리만, 제3자·미확정은 불가
-- 대상 테이블: public.reservation_contacts
begin;
\ir _helpers.psql
select plan(8);

select pg_temp.create_member('ka5@test.local', 'ctProv') as a \gset
select pg_temp.create_member('kc5@test.local', 'ctCust') as c \gset
select pg_temp.create_member('kd5@test.local', 'ctOther') as d \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '연락 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '연락 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'d', :'today'::date + 11, '연락 상품', 'requested', null);
select id::text as r1 from public.product_reservations where status = 'accepted' \gset
select id::text as r2 from public.product_reservations where status = 'requested' \gset

select pg_temp.login_as(:'c');
select lives_ok($$ select public.set_reservation_contact('$$ || :'r1' || $$'::uuid, '010-1234-5678') $$, '고객이 연락처를 남긴다');
select is((select theirs from public.my_reservation_contacts()), null, '상대가 남기기 전에는 상대 연락처가 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select theirs from public.my_reservation_contacts()), '010-1234-5678', '메이트는 확정 예약의 고객 연락처를 본다');
select lives_ok($$ select public.set_reservation_contact('$$ || :'r1' || $$'::uuid, 'pro@example.com') $$, '사업자도 남긴다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select theirs from public.my_reservation_contacts()), 'pro@example.com', '고객은 사업자 연락처를 본다');
select throws_ok($$ select public.set_reservation_contact('$$ || :'r2' || $$'::uuid, '010-0000-0000') $$, 'P0002', null, '남의 예약에는 남길 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select is((select count(*)::int from public.my_reservation_contacts()), 0, '제3자·미확정 예약에는 아무것도 보이지 않는다');
select throws_ok($$ select public.set_reservation_contact('$$ || :'r2' || $$'::uuid, '010-0000-0000') $$, '23514', null, '미확정 예약에는 남길 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
