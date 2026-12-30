-- 결제·정산 준비 구조: 금액 합의 시 예상 수수료·지급액 계획 자동 생성, 취소 시 계획 취소, 수수료 설정은 운영만
-- 대상 테이블: public.reservation_payment_plans, public.platform_fee_settings
begin;
\ir _helpers.psql
select plan(20);

select pg_temp.create_member('pa2@test.local', 'payProv') as a \gset
select pg_temp.create_member('pc2@test.local', 'payCust') as c \gset
select pg_temp.create_member('pd2@test.local', 'payOther') as d \gset
select pg_temp.create_member('pe2@test.local', 'payAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '결제 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', :'today'::date + 10, '결제 상품', 'accepted', now());
select id::text as r1 from public.product_reservations \gset

select pg_temp.login_anon();
select throws_ok($$ select * from public.reservation_payment_plans $$, '42501', null, '비로그인은 결제 계획 표를 읽을 수 없다');
select throws_ok($$ select * from public.platform_fee_settings $$, '42501', null, '비로그인은 수수료 설정을 읽을 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok($$ select public.admin_set_platform_fee_bps(500, '고객이 시도') $$, '42501', null, '일반 회원은 수수료를 바꿀 수 없다');
select throws_ok($$ select * from public.admin_payment_overview() $$, '42501', null, '일반 회원은 결제 현황을 볼 수 없다');
select pg_temp.logout();

-- 수수료 정책은 미정(null)이 기본이다. 여기서는 운영이 값을 정한 뒤의 계산을 확인한다
select is((select fee_bps from public.platform_fee_settings), null, '수수료율은 정해지지 않은 상태가 기본이다');
select pg_temp.login_as(:'e', 'aal2');
select lives_ok($$ select public.admin_set_platform_fee_bps(1000, '계산 확인용') $$, '운영이 수수료 정책을 입력할 수 있다');
select pg_temp.logout();
-- 합의 전에는 계획이 없다. 사업자 제안 → 고객 수락으로 계획 생성
select pg_temp.login_as(:'a');
select set_config('t.q', public.provider_propose_quote(:'r1'::uuid, 450005, '')::text, false);
select is((select count(*)::int from public.provider_my_payment_plans()), 0, '제안만으로는 결제 계획이 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select public.customer_respond_quote(current_setting('t.q')::uuid, 'accept');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select gross_amount from public.provider_my_payment_plans()), 450005, '합의 금액이 총액이 된다');
select is((select fee_amount from public.provider_my_payment_plans()), 45000, '수수료는 10%를 내림해 계산한다');
select is((select provider_payout from public.provider_my_payment_plans()), 405005, '지급 예정액 = 총액 - 수수료');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select is((select count(*)::int from public.provider_my_payment_plans()), 0, '다른 메이트에게는 보이지 않는다');
select pg_temp.logout();

-- 운영: 수수료 변경은 이후 합의 건에만 적용, 기존 계획 금액은 그대로
select pg_temp.login_as(:'e', 'aal2');
select is((select plans_draft from public.admin_payment_overview()), 1::bigint, '운영 현황에 초안 1건');
select throws_ok($$ select public.admin_set_platform_fee_bps(3500, '너무 높음') $$, '22023', null, '30%를 넘는 수수료는 거부');
select throws_ok($$ select public.admin_set_platform_fee_bps(500, '') $$, '22023', null, '사유 없이는 바꿀 수 없다');
select lives_ok($$ select public.admin_set_platform_fee_bps(500, '프로모션 기간 인하') $$, '운영이 수수료를 바꿀 수 있다');
select pg_temp.logout();
select is((select fee_bps from public.reservation_payment_plans), 1000, '이미 만든 계획의 수수료율은 바뀌지 않는다');

-- 취소 시 계획도 취소, 금액 변경 불가
update public.product_reservations set status = 'cancelled' where id = :'r1'::uuid;
select is((select status from public.reservation_payment_plans), 'cancelled', '예약이 취소되면 계획도 취소된다');
select throws_ok($$ update public.reservation_payment_plans set gross_amount = 1 $$, '23514', null, '계획 금액은 바꿀 수 없다');

-- 미정으로 되돌리면 합의 금액만 기록하고 수수료·지급액은 만들지 않는다
select pg_temp.login_as(:'e', 'aal2');
select public.admin_set_platform_fee_bps(null, '정책 미정으로 되돌림');
select pg_temp.logout();
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', :'today'::date + 12, '결제 상품', 'accepted', now()) returning id as r2 \gset
insert into public.reservation_quotes (reservation_id, proposed_by, amount) values (:'r2', :'a', 300000);
update public.reservation_quotes set status = 'accepted' where reservation_id = :'r2';
select is((select gross_amount from public.reservation_payment_plans where reservation_id = :'r2'), 300000, '미정이어도 합의 금액은 기록한다');
select is((select num_nonnulls(fee_bps, fee_amount, provider_payout) from public.reservation_payment_plans where reservation_id = :'r2'), 0, '미정이면 수수료·지급액을 만들지 않는다');

select * from finish();
rollback;
