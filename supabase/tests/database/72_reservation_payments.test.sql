-- 결제 상태(테스트 결제): 서버 금액 계산, 수락 후 결제, 중복 방지, 취소 시 환불 검토, 운영에서는 꺼짐
-- 대상 테이블: public.reservation_payments, public.reservation_payment_events
begin;
\ir _helpers.psql
select plan(27);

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
select pg_temp.create_member('xa@test.local', 'xxProvA') as a \gset
select pg_temp.create_member('xb@test.local', 'xxProvB') as b \gset
select pg_temp.create_member('xc@test.local', 'xxCustC') as c \gset
select pg_temp.create_member('xd@test.local', 'xxCustD') as d \gset
select pg_temp.create_member('xe@test.local', 'xxAdmin') as e \gset
select pg_temp.grant_role_direct(:'e', 'admin');
select pg_temp.make_provider(:'a', 'emcee', '박사회', '1000000009', :'e', 'x-a', '{감성적인}');
select pg_temp.make_provider(:'b', 'singer', '이축가', '1000000014', :'e', 'x-b');
select pg_temp.publish(:'a', 'emcee', '사회 상품', 300000) as sa \gset
select pg_temp.publish(:'b', 'singer', '축가 상품', 500000) as sb \gset
select (now() at time zone 'Asia/Seoul')::date + 10 as day \gset


update public.app_settings set test_payments_enabled = false where id;
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.reservation_payments $$, '42501', null, '회원은 결제 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.reservation_payment_events $$, '42501', null, '회원은 결제 이력 표를 직접 읽을 수 없다');
select set_config('t.r', public.customer_request_reservation(:'sa', :'day', '{연장}', '')::text, false);
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), '22023', null, '테스트 결제가 꺼진 환경(운영)에서는 결제되지 않는다');
select is((select payment_status from public.my_reservation_payments()), 'unpaid', '결제 전 상태다');
select is((select amount from public.my_reservation_payments()), 350000::bigint, '금액은 기본 가격 + 옵션으로 서버가 계산한다');
select pg_temp.logout();
update public.app_settings set test_payments_enabled = true where id;

select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), 'P0002', null, '남의 예약은 결제할 수 없다');
select is((select count(*)::int from public.my_reservation_payments()), 0, '남의 결제 상태는 보이지 않는다');
select set_config('t.r2', public.customer_request_reservation(:'sa', :'day', '{}', '')::text, false);
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), '22023', '메이트가 수락하면 결제할 수 있어요', '수락 전에는 결제할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(current_setting('t.r')::uuid, 'accept', ''), 'awaiting_payment', '수락하면 결제 대기가 된다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select lives_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), '테스트 결제를 한다');
select is((select status from public.my_reservations()), 'accepted', '결제하면 예약이 확정된다');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r')), '22023', '이미 결제한 예약이에요', '두 번 결제할 수 없다');
select pg_temp.logout();
select is((select status from public.product_reservations where id = current_setting('t.r2')::uuid), 'declined', '같은 날 다른 요청은 마감된다');
select is((select private.product_day_open(p.id, :'day') from public.products p where p.slug = :'sa'), false, '날짜가 마감되어 이중 예약을 막는다');
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, current_setting('t.r2')), '22023', null, '마감된 요청은 결제할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_propose_quote(%L, 900000, '') $$, current_setting('t.r')), '22023', null, '결제한 예약은 금액을 바꿀 수 없다');
select is((select paid_amount from public.my_reservation_payments() where payment_status = 'approved'), 350000, '메이트도 자기 예약의 결제 상태를 본다');
select lives_ok(format($$ select public.provider_cancel_reservation(%L, '개인 사정으로 취소합니다') $$, current_setting('t.r')), '메이트가 취소한다');
select throws_ok($$ select * from public.admin_list_payments() $$, '42501', null, '메이트는 관리자 거래 목록을 볼 수 없다');
select pg_temp.logout();
select is((select status from public.reservation_payments), 'refund_required', '취소되면 환불 검토 필요가 된다');
select set_config('t.pay', (select id from public.reservation_payments)::text, false);
select pg_temp.login_as(:'e');
select throws_ok(format($$ select public.admin_record_test_refund(%L, 100, '사유 있음') $$, current_setting('t.pay')), '42501', null, '2단계 인증 없는 관리자는 환불을 기록할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'e', 'aal2');
select throws_ok(format($$ select public.admin_record_test_refund(%L, 350001, '초과 환불') $$, current_setting('t.pay')), '22023', null, '결제 금액보다 많이 환불할 수 없다');
select lives_ok(format($$ select public.admin_record_test_refund(%L, 350000, '메이트 사정') $$, current_setting('t.pay')), '환불을 기록한다');
select is((select jsonb_array_length(history) from public.admin_list_payments()), 3, '결제·취소·환불 이력이 모두 남는다');
select ok((public.admin_business_overview() ->> 'providers')::int >= 2, '관리자 현황을 본다');
select pg_temp.logout();
select throws_ok($$ update public.reservation_payments set amount = 1 $$, '23514', null, '결제 금액은 바꿀 수 없다');
select throws_ok($$ delete from public.reservation_payment_events $$, '42501', null, '결제 이력은 지울 수 없다');

select * from finish();
rollback;
