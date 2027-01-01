-- 메이트 수락 후 결제, 확정된 날짜 지우기 막기, 지난 예약의 연락처 가림 (D-069)
-- 대상 테이블: public.product_reservations, public.product_availability, public.reservation_contacts
begin;
\ir _helpers.psql
select plan(53);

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

-- 시험에서만: 이미 정한 결제 기한을 과거로 옮긴다
create or replace function pg_temp.make_due_past(p_id uuid) returns void language plpgsql as $$
begin
  alter table public.product_reservations disable trigger product_reservations_guard;
  update public.product_reservations set payment_due_at = now() - interval '1 second' where id = p_id;
  alter table public.product_reservations enable trigger product_reservations_guard;
end;
$$;
select pg_temp.create_member('ya@test.local', 'yyProvA') as a \gset
select pg_temp.create_member('yb@test.local', 'yyProvB') as b \gset
select pg_temp.create_member('yc@test.local', 'yyCustC') as c \gset
select pg_temp.create_member('yd@test.local', 'yyCustD') as d \gset
select pg_temp.create_member('ye@test.local', 'yyAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e', 'y-a');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e', 'y-b');
select pg_temp.publish(:'a', 'emcee', '사회 상품', 300000) as sa \gset
select pg_temp.publish(:'b', 'singer', '축가 상품', 500000) as sb \gset
select id as pa from public.products where slug = :'sa' \gset
select id as pb from public.products where slug = :'sb' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
select :'today'::date + 10 as day \gset
select :'today'::date + 11 as day2 \gset
select :'today'::date + 12 as day3 \gset

-- 1) 결제가 꺼진 환경(운영 기본값): 수락하면 바로 확정
select pg_temp.login_as(:'c');
select set_config('t.off', public.customer_request_reservation(:'sa', :'day3', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(current_setting('t.off')::uuid, 'accept', ''), 'accepted', '결제가 꺼져 있으면 수락 = 확정');
select pg_temp.logout();
select is((select payment_due_at from public.product_reservations where id = current_setting('t.off')::uuid), null, '그때는 결제 기한이 없다');
update public.app_settings set test_payments_enabled = true where id;

-- 2) 결제가 켜진 환경: 수락 → 결제 대기, 날짜를 잡아 둔다
select pg_temp.login_as(:'c');
select set_config('t.r', public.customer_request_reservation(:'sa', :'day', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'d');
select set_config('t.r2', public.customer_request_reservation(:'sa', :'day', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(current_setting('t.r')::uuid, 'accept', '반갑습니다'), 'awaiting_payment', '수락하면 결제 대기');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept', '') $$, current_setting('t.r2')), '22023', null, '날짜를 잡아 둔 동안 같은 날 다른 요청은 수락할 수 없다');
select is((select payment_due_at is not null from public.my_reservation_payments() where reservation_id = current_setting('t.r')::uuid), true, '메이트도 결제 기한을 본다');
select pg_temp.logout();
select is((select payment_due_at from public.product_reservations where id = current_setting('t.r')::uuid), now() + interval '24 hours', '결제 기한은 24시간 뒤');
select is((select status from public.product_reservations where id = current_setting('t.r2')::uuid), 'requested', '같은 날 다른 요청은 결제될 때까지 남아 있다');
select is(private.product_day_open(:'pa', :'day'), false, '잡아 둔 날짜는 다른 고객이 고를 수 없다');
select ok(exists (select 1 from public.notifications where user_id = :'c' and kind = 'reservation.awaiting_payment'), '고객에게 결제하라고 알린다');
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), 'P0002', null, '남의 예약은 결제할 수 없다');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r2')), '22023', '메이트가 수락하면 결제할 수 있어요', '수락 전에는 서버가 결제를 거절한다');
select pg_temp.logout();
select throws_ok(format($$ update public.product_reservations set payment_due_at = now() + interval '9 days' where id = %L $$, current_setting('t.r')), '23514', null, '정한 결제 기한은 바꿀 수 없다');
select throws_ok(format($$ update public.product_reservations set status = 'requested' where id = %L $$, current_setting('t.r')), '23514', null, '결제 대기를 요청으로 되돌릴 수 없다');

-- 3) 결제하면 확정되고 메모가 남으며 같은 날 나머지는 마감된다
select pg_temp.login_as(:'c');
select lives_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), '기한 안에 결제한다');
select pg_temp.logout();
select is((select status || '/' || provider_note from public.product_reservations where id = current_setting('t.r')::uuid), 'accepted/반갑습니다', '확정되고 메이트 메모는 그대로다');
select is((select status from public.product_reservations where id = current_setting('t.r2')::uuid), 'declined', '같은 날 다른 요청은 그때 마감된다');

-- 4) 기한이 막 지난 결제, 자동으로 풀림
select pg_temp.login_as(:'c');
select set_config('t.x', public.customer_request_reservation(:'sb', :'day', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'d');
select set_config('t.x2', public.customer_request_reservation(:'sb', :'day', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'b');
select is(public.provider_respond_reservation(current_setting('t.x')::uuid, 'accept', ''), 'awaiting_payment', '다른 메이트가 수락한다');
select pg_temp.logout();
select pg_temp.make_due_past(current_setting('t.x')::uuid);
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.x')), '22023', '결제 기한이 지났어요. 다시 요청해 주세요', '기한이 1초라도 지나면 결제할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.reservation_payments where reservation_id = current_setting('t.x')::uuid), 0, '거절된 결제는 기록되지 않는다');
select is(private.product_day_open(:'pb', :'day'), true, '기한이 지난 순간 날짜가 다시 열린다');
select pg_temp.login_as(:'b');
select is(public.provider_respond_reservation(current_setting('t.x2')::uuid, 'accept', ''), 'awaiting_payment', '그 날짜의 다른 요청을 수락할 수 있다');
select pg_temp.logout();
select is(private.expire_unpaid_reservations(), 1, '기한이 지난 예약 1건을 정리한다');
select is(private.expire_unpaid_reservations(), 0, '두 번 정리하지 않는다');
select is((select status || '/' || provider_note from public.product_reservations where id = current_setting('t.x')::uuid), 'cancelled/결제 기한이 지나 자동으로 취소되었어요', '이유와 함께 취소된다');
select is((select status from public.product_reservations where id = current_setting('t.x2')::uuid), 'awaiting_payment', '기한이 남은 예약은 건드리지 않는다');
select is((select count(*)::int from public.notifications where user_id in (:'b', :'c') and kind = 'reservation.payment_expired'), 2, '고객과 메이트 양쪽에 알린다');

-- 5) 결제 대기 중 금액 제안, 메이트 취소, 고객 취소
select pg_temp.login_as(:'b');
select set_config('t.q', public.provider_propose_quote(current_setting('t.x2')::uuid, 450000, '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.x2')), '22023', '메이트가 제안한 금액에 먼저 답해 주세요', '제안에 답하기 전에는 결제할 수 없다');
select is(public.customer_respond_quote(current_setting('t.q')::uuid, 'accept'), 'accepted', '결제 전에 금액을 합의한다');
select is((select amount from public.my_reservation_payments() where reservation_id = current_setting('t.x2')::uuid), 450000::bigint, '합의한 금액을 결제한다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.provider_cancel_reservation(%L, '남의 예약 취소') $$, current_setting('t.x2')), 'P0002', null, '다른 사람은 취소할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select lives_ok(format($$ select public.provider_cancel_reservation(%L, '갑자기 일정이 생겼어요') $$, current_setting('t.x2')), '결제 대기 중에도 메이트가 취소할 수 있다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.x2')), '22023', '결제할 수 없는 예약이에요', '취소된 예약은 결제할 수 없다');
select set_config('t.y', public.customer_request_reservation(:'sb', :'day', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'b');
select is(public.provider_respond_reservation(current_setting('t.y')::uuid, 'accept', ''), 'awaiting_payment', '다시 요청하고 수락한다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select lives_ok(format($$ select public.customer_cancel_reservation(%L) $$, current_setting('t.y')), '고객도 결제하기 전에 취소할 수 있다');
select pg_temp.logout();
select is(private.product_day_open(:'pb', :'day'), true, '취소하면 날짜가 바로 열린다');

-- 6) 행사 구성 중 일부만 결제
select pg_temp.login_as(:'c');
select set_config('t.o', public.customer_request_order(format('[{"slug":"%s"},{"slug":"%s"}]', :'sa', :'sb')::jsonb, :'day2', '')::text, false);
select pg_temp.logout();
select set_config('t.oa', (select r.id::text from public.product_reservations r where r.product_id = :'pa' and r.event_day = :'day2'), false);
select set_config('t.ob', (select r.id::text from public.product_reservations r where r.product_id = :'pb' and r.event_day = :'day2'), false);
select pg_temp.login_as(:'a');
select public.provider_respond_reservation(current_setting('t.oa')::uuid, 'accept', '');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select public.provider_respond_reservation(current_setting('t.ob')::uuid, 'accept', '');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select lives_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.oa')), '구성 중 하나만 결제한다');
select is((select status from public.my_orders() where order_id = current_setting('t.o')::uuid), 'pending', '남은 결제가 있으면 진행 중이다');
select pg_temp.logout();
select pg_temp.make_due_past(current_setting('t.ob')::uuid);
select is(private.expire_unpaid_reservations(), 1, '결제하지 않은 것만 풀린다');
select is((select status from public.product_reservations where id = current_setting('t.oa')::uuid), 'accepted', '결제한 예약은 그대로 확정이다');
select pg_temp.login_as(:'c');
select is((select status from public.my_orders() where order_id = current_setting('t.o')::uuid), 'partial', '구성은 일부 확정이 된다');
select pg_temp.logout();

-- 7) 행사가 가까운 날짜
select is(private.payment_cutoff(date '2027-05-22'), timestamptz '2027-05-21 18:00+09', '마지막 결제 시각은 행사 전날 오후 6시(한국)');
insert into public.product_availability (product_id, day, state) values (:'pb', :'today', 'open');
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L, '{}', '') $$, :'sb', :'today'), '22023', '행사가 너무 가까워 결제할 시간이 없어요. 다른 날짜를 골라 주세요', '결제할 시간이 없는 날짜는 요청을 받지 않는다');
select pg_temp.logout();

-- 8) 확정되었거나 결제를 기다리는 날짜는 지울 수 없다
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_set_product_days(%L, array[%L::date], 'clear') $$, :'pa', :'day'), '22023', null, '확정된 날짜는 지울 수 없다');
select is(public.provider_set_product_days(:'pa', array[:'day'::date], 'closed'), 1, '받지 않기로는 바꿀 수 있다');
select is(public.provider_set_product_days(:'pa', array[:'day'::date + 5], 'clear'), 1, '예약이 없는 날짜는 지울 수 있다');
select pg_temp.logout();

-- 9) 지난 예약의 연락처
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
select p.id, p.published_version_id, p.provider_id, :'d', :'today'::date - g, '지난 상품', 'accepted', now() from public.products p, unnest(array[30, 31, 32]) g where p.id = :'pa';
insert into public.reservation_contacts (reservation_id, user_id, contact)
select id, customer_id, '010-0000-00' || (:'today'::date - event_day) from public.product_reservations where product_title = '지난 상품';
insert into public.product_disputes (reservation_id, opened_by, opener_role, category, body)
select id, customer_id, 'customer', 'other', '아직 해결되지 않은 신고입니다' from public.product_reservations where product_title = '지난 상품' and event_day = :'today'::date - 32;
select set_config('t.p30', (select id::text from public.product_reservations where event_day = :'today'::date - 30), false);
select set_config('t.p31', (select id::text from public.product_reservations where event_day = :'today'::date - 31), false);
select set_config('t.p32', (select id::text from public.product_reservations where event_day = :'today'::date - 32), false);
select pg_temp.login_as(:'a');
select is((select theirs from public.my_reservation_contacts() where reservation_id = current_setting('t.p30')::uuid), '010-0000-0030', '행사 30일까지는 보인다');
select is((select coalesce(theirs, '없음') || hidden::text from public.my_reservation_contacts() where reservation_id = current_setting('t.p31')::uuid), '없음true', '30일이 지나면 가린다');
select is((select theirs from public.my_reservation_contacts() where reservation_id = current_setting('t.p32')::uuid), '010-0000-0032', '진행 중인 신고가 있으면 보인다');
select throws_ok(format($$ select public.set_reservation_contact(%L, '010-9999-9999') $$, current_setting('t.p30')), '23514', null, '지난 예약에는 새로 남길 수 없다');
select pg_temp.logout();
update public.product_disputes set status = 'resolved' where reservation_id = current_setting('t.p32')::uuid;
select pg_temp.login_as(:'a');
select is((select theirs from public.my_reservation_contacts() where reservation_id = current_setting('t.p32')::uuid), null, '신고가 해결되면 가린다');
select pg_temp.logout();

-- 10) 탈퇴, 권한
select pg_temp.login_as(:'d');
select throws_ok($$ select private.expire_unpaid_reservations() $$, '42501', null, '회원은 정리 함수를 부를 수 없다');
select throws_ok($$ select private.hold_for_payment(gen_random_uuid(), '') $$, '42501', null, '회원은 수락 함수를 직접 부를 수 없다');
select throws_ok($$ update public.product_reservations set status = 'accepted' $$, '42501', null, '회원은 예약 상태를 직접 바꿀 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
