-- 예약 재설계 (D-079): 확정 전 금액 확인, 고객 바로 취소, 시간·장소, 상태 기록, 메이트 탈퇴 정리
-- 대상 테이블: public.reservation_status_history, public.reservation_event_info, public.provider_withdrawals
begin;
\ir _helpers.psql
select plan(100);

select pg_temp.create_member('ba@test.local', 'bbProvA') as a \gset
select pg_temp.create_member('bb@test.local', 'bbProvB') as b \gset
select pg_temp.create_member('bc@test.local', 'bbCustC') as c \gset
select pg_temp.create_member('bd@test.local', 'bbCustD') as d \gset
select pg_temp.create_member('be@test.local', 'bbAdmin') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name, slug) values (:'a', 'emcee', '박사회', 'bb-a'), (:'b', 'photographer', '이사진', 'bb-b');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
select u, 'individual', n, '상호', '대표', '서울특별시 강남구 1', '서울', '서비스업', u || '/biz.pdf', u from (values (:'a'::uuid, '1000000009'), (:'b'::uuid, '1000000014')) x(u, n);
insert into public.products (provider_id, category_slug) values (:'a', 'emcee'), (:'b', 'photographer');
select id as pa, slug as sa from public.products where provider_id = :'a' \gset
select id as pb, slug as sb from public.products where provider_id = :'b' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
select id, 1, case when provider_id = :'a' then '사회 상품' else '사진 상품' end, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 취소 가능' from public.products;
insert into public.product_version_options (version_id, position, name, extra_price) select id, 1, '추가 촬영', 50000 from public.product_versions where product_id = :'pb';
update public.product_versions set status = 'submitted', submitted_at = now();
update public.product_versions set status = 'approved', reviewed_at = now();
update public.products p set published_version_id = v.id from public.product_versions v where v.product_id = p.id;
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_availability (product_id, day, state) select p.id, :'today'::date + g, 'open' from public.products p, generate_series(10, 40) g;
create function pg_temp.ask(p_who uuid, p_slug text, p_plus integer, p_start time default null, p_region text default null, p_venue text default null) returns text language plpgsql as $$
declare v uuid; begin
  perform pg_temp.login_as(p_who);
  v := public.customer_request_reservation(p_slug, (now() at time zone 'Asia/Seoul')::date + p_plus, '{}', '', p_start, p_region, p_venue);
  perform pg_temp.logout();
  return v::text;
end $$;
create function pg_temp.st(p_id text) returns text language sql security definer as $$ select status || '/' || (price_agreed_at is not null)::text || '/' || coalesce(ended_by, '-') from public.product_reservations where id = p_id::uuid $$;
create function pg_temp.past_due(p_id text) returns void language plpgsql security definer as $$ begin
  set local session_replication_role = replica; update public.product_reservations set payment_due_at = now() - interval '1 second' where id = p_id::uuid; set local session_replication_role = origin; end $$;

-- 1) 등록 가격 그대로 수락하면 바로 확정, 다르면 고객이 동의해야 확정
select pg_temp.ask(:'c', :'sa', 10) as r1 \gset
select pg_temp.ask(:'c', :'sa', 11) as r2 \gset
select pg_temp.ask(:'d', :'sa', 11) as r2b \gset
select pg_temp.ask(:'c', :'sa', 12) as r3 \gset
select pg_temp.ask(:'c', :'sa', 13) as r4 \gset
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(:'r1', 'accept', '', 300000), 'accepted', '등록 가격과 같은 금액이면 바로 확정');
select is((select count(*)::int from public.provider_reservation_quotes() where reservation_id = :'r1'), 0, '같은 금액이면 따로 동의를 구하지 않는다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept', '', 500) $$, :'r2'), '22023', null, '너무 작은 금액은 거절');
select is(public.provider_respond_reservation(:'r2', 'accept', '거리가 멀어요', 350000), 'awaiting_price', '다른 금액이면 고객 확인을 기다린다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept', '') $$, :'r2b'), '22023', null, '확인을 기다리는 동안 같은 날 다른 예약은 수락할 수 없다');
select throws_ok(format($$ select public.provider_withdraw_quote((select quote_id from public.provider_reservation_quotes() where reservation_id = %L)) $$, :'r2'), '22023', null, '고객이 확인하는 금액은 그냥 거둘 수 없다');
select pg_temp.logout();
select is(pg_temp.st(:'r1'), 'accepted/true/-', '확정되면 금액도 정해진다');
select is(pg_temp.st(:'r2'), 'awaiting_payment/false/-', '아직 확정이 아니다');
select is((select payment_due_at from public.product_reservations where id = :'r2'), now() + interval '24 hours', '행사가 멀면 24시간 안에 확인한다');
select is(private.product_day_open(:'pa', :'today'::date + 11), false, '확인하는 동안 날짜를 잡아 둔다');
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'quote.proposed'), 1, '고객에게 금액을 알린다');
select ok(not exists (select 1 from public.notifications where user_id = :'c' and kind = 'reservation.accepted' and body like '%' || to_char(:'today'::date + 11, 'YYYY-MM-DD')), '확정됐다고 알리지 않는다');

-- 고쳐 보내면 앞의 제안은 없어지고 기한은 그대로
select pg_temp.login_as(:'a');
select lives_ok(format($$ select public.provider_propose_quote(%L, 340000, '') $$, :'r2'), '금액을 고쳐 다시 보낸다');
select pg_temp.logout();
select is((select string_agg(amount || ':' || status, ',' order by amount) from public.reservation_quotes where reservation_id = :'r2'), '340000:proposed,350000:withdrawn', '새 금액만 남는다');
select id as q2 from public.reservation_quotes where reservation_id = :'r2' and status = 'proposed' \gset
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_respond_quote(%L, 'accept') $$, :'q2'), 'P0002', null, '남의 금액에는 답할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is(public.customer_respond_quote(:'q2', 'accept'), 'accepted', '고객이 동의한다');
select is((select amount from public.my_reservation_payments() where reservation_id = :'r2'), 340000::bigint, '동의한 금액이 예약 금액이다');
select pg_temp.logout();
select is(pg_temp.st(:'r2'), 'accepted/true/-', '동의하면 바로 확정');
select is(pg_temp.st(:'r2b'), 'declined/false/system', '같은 날 다른 요청은 자동 거절로 남는다');
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_propose_quote(%L, 999000, '') $$, :'r2'), '22023', null, '확정한 뒤에는 금액을 바꿀 수 없다');
select throws_ok(format($$ select public.provider_propose_quote(%L, 999000, '') $$, :'r1'), '22023', null, '등록 가격으로 확정한 예약도 마찬가지');
-- 고객이 거절
select is(public.provider_respond_reservation(:'r3', 'accept', '', 500000), 'awaiting_price', '금액을 올려 수락');
select is(public.provider_respond_reservation(:'r4', 'accept', '', 500000), 'awaiting_price', '하나 더');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select public.customer_respond_quote(quote_id, 'reject') from public.my_reservation_quotes() where reservation_id = :'r3'), 'rejected', '고객이 거절한다');
select pg_temp.logout();
select is(pg_temp.st(:'r3'), 'cancelled/false/customer', '동의하지 않으면 예약하지 않은 것으로 끝난다');
select is(private.product_day_open(:'pa', :'today'::date + 12), true, '날짜가 다시 열린다');
select is(private.cancelled_dispute_until(:'r3'), null, '확정된 적이 없어 신고 대상이 아니다');
-- 기한이 지나면
select pg_temp.past_due(:'r4');
select id as q4 from public.reservation_quotes where reservation_id = :'r4' \gset
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_respond_quote(%L, 'accept') $$, :'q4'), '22023', '금액을 확인할 수 있는 기한이 지났어요. 다시 요청해 주세요', '기한이 지나면 동의할 수 없다');
select pg_temp.logout();
select is(private.expire_unpaid_reservations(), 1, '기한이 지난 한 건을 정리한다');
select is(pg_temp.st(:'r4'), 'cancelled/false/system', '자동으로 끝난 것으로 남는다');
select is((select count(*)::int from public.notifications where user_id in (:'a', :'c') and kind = 'reservation.price_expired'), 2, '양쪽에 알린다');
select is((select count(*)::int from public.notifications where kind = 'reservation.payment_expired'), 0, '결제 기한이라고 말하지 않는다');

-- 기한 계산
select is(private.price_due(:'today'::date), least(now() + interval '2 hours', (:'today'::date + 1)::timestamp at time zone 'Asia/Seoul'), '행사 당일이면 두 시간, 당일은 넘기지 않는다');
select is(private.price_due(:'today'::date + 30), now() + interval '24 hours', '멀면 24시간');
update public.app_settings set test_payments_enabled = true where id;
select is(private.price_due(date '2020-01-02'), timestamptz '2020-01-01 16:00+09', '결제를 받으면 결제할 두 시간을 남긴다');

-- 2) 결제를 받는 환경: 금액 동의 → 결제 대기 → 확정
select pg_temp.ask(:'c', :'sa', 14) as p1 \gset
select pg_temp.login_as(:'a');
select is(public.provider_respond_reservation(:'p1', 'accept', '', 320000), 'awaiting_price', '결제를 받아도 금액 확인이 먼저다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_test_pay_reservation(%L) $$, :'p1'), '22023', '메이트가 제안한 금액에 먼저 답해 주세요', '동의하기 전에는 결제할 수 없다');
select is((select public.customer_respond_quote(quote_id, 'accept') from public.my_reservation_quotes() where reservation_id = :'p1'), 'accepted', '동의한다');
select pg_temp.logout();
select is(pg_temp.st(:'p1'), 'awaiting_payment/true/-', '이제 결제를 기다린다');
select throws_ok(format($$ update public.product_reservations set payment_due_at = now() + interval '9 days' where id = %L $$, :'p1'), '23514', null, '정한 결제 기한은 더 바꿀 수 없다');
select throws_ok(format($$ update public.product_reservations set price_agreed_at = null where id = %L $$, :'p1'), '23514', null, '동의한 기록은 지울 수 없다');
select pg_temp.login_as(:'c');
select lives_ok(format($$ select public.customer_test_pay_reservation(%L) $$, :'p1'), '결제한다');
select is((select paid_amount from public.my_cancel_terms(:'p1')), 320000, '취소 화면에 결제한 금액이 보인다');
select lives_ok(format($$ select public.customer_cancel_confirmed_reservation(%L, '') $$, :'p1'), '결제한 예약도 바로 취소한다');
select pg_temp.logout();
select is((select status from public.reservation_payments where reservation_id = :'p1'), 'refund_required', '환불은 운영팀 확인으로 넘긴다. 금액을 마음대로 정하지 않는다');
select is((select count(*)::int from public.notifications where user_id = :'adm' and kind = 'admin.customer_cancelled_paid'), 1, '운영팀에 알린다');
update public.app_settings set test_payments_enabled = false where id;

-- 3) 고객이 확정된 예약을 바로 취소
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_cancel_confirmed_reservation(%L, '') $$, :'r1'), 'P0002', null, '남의 예약은 취소할 수 없다');
select is((select count(*)::int from public.my_cancel_terms(:'r1')), 0, '남의 취소 정보는 볼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select policy || '/' || coalesce(paid_amount::text, '없음') from public.my_cancel_terms(:'r1')), '행사 7일 전까지 취소 가능/없음', '예약할 때의 정책과 결제한 금액을 본다');
select throws_ok(format($$ select public.customer_request_reservation_change(%L, 'cancel') $$, :'r1'), '22023', null, '취소는 승인받지 않는다');
select lives_ok(format($$ select public.customer_request_reservation_change(%L, 'reschedule', %L::date, '') $$, :'r1', (:'today'::date + 20)::text), '날짜 변경은 지금처럼 요청한다');
select lives_ok(format($$ select public.customer_cancel_confirmed_reservation(%L, '일정이 바뀌었습니다') $$, :'r1'), '바로 취소한다');
select throws_ok(format($$ select public.customer_cancel_confirmed_reservation(%L, '') $$, :'r1'), '22023', null, '두 번 취소할 수 없다');
select pg_temp.logout();
select is(pg_temp.st(:'r1'), 'cancelled/true/customer', '고객이 취소한 것으로 남는다');
select is((select status from public.reservation_change_requests where reservation_id = :'r1'), 'withdrawn', '보내 둔 날짜 변경 요청은 정리된다');
select is(private.product_day_open(:'pa', :'today'::date + 10), true, '날짜가 다시 열린다');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.customer_cancelled'), 2, '메이트에게 알린다');
select is(private.cancelled_dispute_until(:'r1'), null, '고객이 스스로 취소한 예약은 신고 대상이 아니다');
select pg_temp.login_as(:'a');
select is((select end_note from public.provider_reservations() where id = :'r1'), '일정이 바뀌었습니다', '메이트가 사유를 본다');
select pg_temp.logout();
select throws_ok(format($$ update public.product_reservations set end_note = '고친 사유' where id = %L $$, :'r1'), '23514', null, '끝난 기록은 고칠 수 없다');

-- 거절 사유
select pg_temp.ask(:'c', :'sa', 15) as n1 \gset
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'decline', '', null, 'rude') $$, :'n1'), '22023', null, '정해진 사유만 고를 수 있다');
select is(public.provider_respond_reservation(:'n1', 'decline', '', null, 'region'), 'declined', '사유를 골라 거절한다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is((select ended_by || '/' || end_code from public.my_reservations() where id = :'n1'), 'provider/region', '고객이 사유를 본다');
select pg_temp.logout();

-- 4) 시간과 장소: 시간·지역은 바로, 상세 장소는 확정된 뒤에만 보인다
select pg_temp.ask(:'c', :'sa', 16, '13:00', '서울', '강남구 시험예식장 3층') as v1 \gset
select pg_temp.ask(:'c', :'sa', 17) as v2 \gset
select pg_temp.login_as(:'a');
select is((select concat_ws('/', start_time, region, coalesce(venue, '가림'), venue_waiting) from public.my_reservation_info() where reservation_id = :'v1'), '13:00/서울/가림/t', '확정 전에는 상세 장소를 가린다');
select is((select count(*)::int from public.my_reservation_info() where reservation_id = :'v2'), 0, '아직 미정이면 아무것도 없다');
select public.provider_respond_reservation(:'v1', 'accept', '');
select is((select venue from public.my_reservation_info() where reservation_id = :'v1'), '강남구 시험예식장 3층', '확정되면 보인다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select is((select count(*)::int from public.my_reservation_info()), 0, '다른 회원에게는 보이지 않는다');
select throws_ok(format($$ select public.customer_set_reservation_info(%L, null, null, '남의 장소') $$, :'v1'), 'P0002', null, '남의 예약 정보는 고칠 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select is(public.customer_set_reservation_info(:'v2', '11:30', null, null), 1, '나중에 시간을 적는다');
select is(public.customer_set_reservation_info(:'v2', '11:30', null, null), 0, '같은 내용이면 다시 알리지 않는다');
select is(public.customer_set_reservation_info(:'v1', null, '경기', ''), 1, '정한 것을 미정으로 되돌릴 수도 있다');
select throws_ok(format($$ select public.customer_set_reservation_info(%L, null, '달나라', '') $$, :'v1'), '22023', null, '없는 지역은 거절');
select throws_ok(format($$ select public.customer_set_reservation_info(%L, null, null, '') $$, :'r1'), '22023', null, '끝난 예약은 고칠 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.info_changed'), 2, '바뀔 때만 메이트에게 알린다');
-- 함께 예약한 메이트 모두에게
select pg_temp.login_as(:'c');
select set_config('t.o', public.customer_request_order(format('[{"slug":"%s"},{"slug":"%s"}]', :'sa', :'sb')::jsonb, :'today'::date + 21, '')::text, false);
select is((select public.customer_set_reservation_info(id, '15:00', '서울', '한강 시험장', true) from public.my_reservations() where event_day = :'today'::date + 21 and product_slug = :'sa'), 2, '함께 예약한 두 곳에 한 번에 적는다');
select throws_ok($$ select * from public.reservation_event_info $$, '42501', null, '표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.reservation_status_history $$, '42501', null, '상태 기록 표를 직접 읽을 수 없다');
select throws_ok($$ select * from public.provider_withdrawals $$, '42501', null, '탈퇴 표를 직접 읽을 수 없다');
select throws_ok(format($$ select * from public.admin_reservation_history(%L) $$, :'r1'), '42501', null, '상태 기록은 관리자만 본다');
select pg_temp.logout();

-- 5) 상태 기록
select pg_temp.login_as(:'adm', 'aal2');
select is((select string_agg(to_status || ':' || actor, ',' order by created_at, event_day, to_status desc) from public.admin_reservation_history(:'r1')), 'requested:customer,cancelled:customer,accepted:provider', '누가 무엇을 바꿨는지 남는다');
select pg_temp.logout();
select throws_ok($$ delete from public.reservation_status_history $$, '42501', null, '기록은 지울 수 없다');

-- 6) 메이트 탈퇴: 새 예약은 바로 막고 남은 예약을 정리한다
select pg_temp.login_as(:'a');
select is(public.withdraw_my_account(), 'scheduled', '확정 예약이 남아 있으면 신청만 된다');
select is(public.withdraw_my_account(), 'scheduled', '두 번 신청해도 한 번이다');
select is((select remaining || '/' || (due_at = requested_at + interval '14 days')::text from public.my_withdrawal()), '2/true', '남은 예약과 마지막 날을 본다');
select is(public.my_can_sell(), false, '새로 팔 수 없다');
select pg_temp.logout();
select is(pg_temp.st(:'v2'), 'declined/false/provider', '답을 기다리던 요청은 바로 거절된다');
select is((select count(*)::int from public.product_reservations where provider_id = :'a' and status = 'accepted'), 2, '확정된 예약은 그대로다');
select pg_temp.login_as(:'d');
select throws_ok(format($$ select public.customer_request_reservation(%L, %L::date, '{}', '') $$, :'sa', (:'today'::date + 30)::text), 'P0002', null, '새 예약은 받지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select ok((select bool_and(leaving_at > now() + interval '13 days') and count(*) = 2 from public.my_reservations() where provider_slug = (select slug from public.provider_profiles where user_id = :'a') and status = 'accepted'), '고객은 남은 예약에서 메이트가 활동을 마칠 날을 본다 (Q11)');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.mate_leaving' and body like '%아직 취소된 것은 아닙니다%'), 2, '신청하면 바로, 예약마다 한 번만 고객에게 알린다');
select pg_temp.login_as(:'a');
select lives_ok($$ select public.cancel_my_withdrawal() $$, '마음을 바꿀 수 있다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.mate_staying'), 2, '신청을 거두면 다시 알린다');
select pg_temp.login_as(:'a');
select is(public.withdraw_my_account(), 'scheduled', '다시 신청한다');
select pg_temp.logout();
select is(private.finish_due_withdrawals(), 0, '기한 전이고 예약이 남아 있으면 끝내지 않는다');
update public.provider_withdrawals set due_at = now() where user_id = :'a';
select is(private.finish_due_withdrawals(), 1, '늦어도 기한에는 탈퇴가 끝난다');
select is((select status::text from public.profiles where id = :'a'), 'withdrawn', '개인정보가 정리된다');
select is(pg_temp.st(:'v1'), 'cancelled/true/provider', '남은 예약은 메이트 사정으로 취소된다');
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.cancelled_by_withdrawal'), 2, '고객에게 알린다');
select pg_temp.login_as(:'c');
select is(public.withdraw_my_account(), 'withdrawn', '고객은 지금처럼 바로 탈퇴한다');
select pg_temp.logout();
select is((select count(*)::int from public.reservation_event_info), 0, '탈퇴하면 행사 장소를 지운다');

select * from finish();
rollback;
