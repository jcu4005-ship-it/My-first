-- 최종 금액 합의: 사업자 제안 → 고객 수락/거절, 확정 예약만, 중복·변경 금지
-- 대상 테이블: public.reservation_quotes
begin;
\ir _helpers.psql
select plan(23);

select pg_temp.create_member('qa@test.local', 'qtProv') as a \gset
select pg_temp.create_member('qc@test.local', 'qtCust') as c \gset
select pg_temp.create_member('qd@test.local', 'qtOther') as d \gset
select pg_temp.create_member('qe@test.local', 'qtAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '견적 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 10, '견적 상품', 'accepted', now()),
 (:'pa', :'va', :'a', :'c', :'today'::date + 12, '견적 상품', 'requested', null),
 (:'pa', :'va', :'a', :'c', :'today'::date - 2, '견적 상품', 'accepted', now());
select id::text as r1 from public.product_reservations where event_day = :'today'::date + 10 \gset
select id::text as rq from public.product_reservations where status = 'requested' \gset
select id::text as rp from public.product_reservations where event_day = :'today'::date - 2 \gset

select pg_temp.login_anon();
select throws_ok($$ select * from public.reservation_quotes $$, '42501', null, '비로그인은 표를 읽을 수 없다');
select throws_ok(format($$ select public.provider_propose_quote(%L, 500000) $$, :'r1'), '42501', null, '비로그인은 제안할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.provider_propose_quote(%L, 500000) $$, :'r1'), 'P0002', null, '다른 메이트는 제안할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.provider_propose_quote(%L, 500000) $$, :'r1'), 'P0002', null, '고객은 금액을 제안할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_propose_quote(%L, 500000) $$, :'rq'), '22023', '확정된 예약에만 금액을 제안할 수 있어요', '확정 전 예약에는 제안 불가');
select throws_ok(format($$ select public.provider_propose_quote(%L, 500000) $$, :'rp'), '22023', null, '지난 예약에는 제안 불가');
select throws_ok(format($$ select public.provider_propose_quote(%L, 10) $$, :'r1'), '22023', null, '너무 작은 금액은 거부');
select set_config('t.q1', public.provider_propose_quote(:'r1'::uuid, 450000, '옵션 포함 금액입니다')::text, false);
select throws_ok(format($$ select public.provider_propose_quote(%L, 460000) $$, :'r1'), '22023', null, '대기 중인 제안이 있으면 새 제안 불가');
select is((select count(*)::int from public.provider_reservation_quotes()), 1, '사업자 목록에 보인다');
select lives_ok(format($$ select public.provider_withdraw_quote(%L) $$, current_setting('t.q1')), '메이트가 제안을 철회할 수 있다');
select is((select count(*)::int from public.provider_reservation_quotes()), 0, '철회한 제안은 목록에서 빠진다');
select set_config('t.q2', public.provider_propose_quote(:'r1'::uuid, 460000, '조정했습니다')::text, false);
select pg_temp.logout();

select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_respond_quote(%L, 'accept') $$, current_setting('t.q2')), 'P0002', null, '당사자가 아니면 응답할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select amount from public.my_reservation_quotes() where quote_id = current_setting('t.q2')::uuid), 460000, '고객이 제안 금액을 본다');
select throws_ok(format($$ select public.customer_respond_quote(%L, 'maybe') $$, current_setting('t.q2')), '22023', null, '수락/거절만 가능');
select is(public.customer_respond_quote(current_setting('t.q2')::uuid, 'accept'), 'accepted', '고객이 금액을 수락한다');
select throws_ok(format($$ select public.customer_respond_quote(%L, 'reject') $$, current_setting('t.q2')), '22023', '이미 처리된 제안이에요', '처리된 제안은 다시 응답할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_propose_quote(%L, 470000) $$, :'r1'), '22023', '금액이 확정된 예약이에요. 확정한 뒤에는 금액을 바꿀 수 없어요', '합의된 뒤에는 새 제안 불가');
select pg_temp.logout();
select throws_ok(format($$ update public.reservation_quotes set amount = 1000 where id = %L $$, current_setting('t.q2')), '23514', null, '제안 금액은 바꿀 수 없다');
select throws_ok(format($$ delete from public.reservation_quotes where id = %L $$, current_setting('t.q2')), '42501', null, '제안은 삭제할 수 없다');

-- 운영 조회 (읽기 전용)
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.admin_list_reservation_quotes() $$, '42501', null, '일반 회원은 운영 금액 조회를 할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal1');
select throws_ok($$ select * from public.admin_list_reservation_quotes() $$, '42501', null, '2단계 인증 전에는 조회할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select is((select amount from public.admin_list_reservation_quotes() where reservation_id = :'r1'::uuid), 460000, '운영팀은 합의된 금액을 본다');
select is((select status from public.admin_list_reservation_quotes() where reservation_id = :'r1'::uuid), 'accepted', '합의 상태가 보인다');
select pg_temp.logout();

select * from finish();
rollback;
