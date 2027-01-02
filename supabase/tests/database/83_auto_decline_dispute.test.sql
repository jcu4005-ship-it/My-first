-- 날짜 변경 자동 거절, 취소된 확정 예약 신고, 분쟁 대화 열람
-- 대상: public.product_reservations, public.product_disputes, public.reservation_messages, public.app_settings
begin;
\ir _helpers.psql
select no_plan();
select pg_temp.create_member('ad-p@test.local', '메이트') as p \gset
select pg_temp.create_member('ad-q@test.local', '다른메이트') as q \gset
select pg_temp.create_member('ad-a@test.local', '고객가') as a \gset
select pg_temp.create_member('ad-b@test.local', '고객나') as b \gset
select pg_temp.create_member('ad-c@test.local', '고객다') as c \gset
select pg_temp.create_member('ad-adm@test.local', '운영') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
create table pg_temp.ids (k text primary key, id uuid);
grant all on pg_temp.ids to authenticated;
create function pg_temp.product(p_user uuid, p_key text) returns void language plpgsql as $$
declare v_p uuid; v_v uuid;
begin
  insert into public.provider_profiles (user_id, category_slug, display_name) values (p_user, 'emcee', '메이트 ' || p_key);
  insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
  values (p_user, 'individual', lpad((abs(hashtext(p_user::text)) % 1000000000)::text, 10, '1'), p_key, p_key, '서울특별시 강남구 1', '서울', '서비스업', p_user::text || '/biz.pdf', p_user);
  insert into public.products (provider_id, category_slug) values (p_user, 'emcee') returning id into v_p;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
  values (v_p, 1, '상품 ' || p_key, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 1000, '7일 전까지') returning id into v_v;
  update public.product_versions set status = 'submitted', submitted_at = now() where id = v_v;
  update public.product_versions set status = 'approved', reviewed_at = now() where id = v_v;
  update public.products set published_version_id = v_v where id = v_p;
  insert into public.product_availability (product_id, day, state) select v_p, current_date + g, 'open' from generate_series(10, 30) g;
  insert into pg_temp.ids values (p_key, v_p), (p_key || 'v', v_v);
end $$;
create function pg_temp.id(k text) returns uuid language sql as $$ select id from pg_temp.ids where ids.k = $1 $$;
-- 예약 한 건. 순서 시험을 위해 요청한 때를 정한다
create function pg_temp.book(p_key text, p_prod text, p_cust uuid, p_day integer, p_status text, p_min integer default 0) returns void language sql as $$
  with x as (insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, requested_at, responded_at)
    select pg_temp.id(p_prod), pg_temp.id(p_prod || 'v'), (select provider_id from public.products where id = pg_temp.id(p_prod)), p_cust, current_date + p_day, '상품 ' || p_prod, p_status, now() - p_min * interval '1 minute', now() returning id)
  insert into pg_temp.ids select p_key, id from x $$;
create function pg_temp.st(k text) returns text language sql security definer as $$ select status from public.product_reservations where id = pg_temp.id(k) $$;
create function pg_temp.move(p_res text, p_cust uuid, p_day integer) returns void language plpgsql as $$
declare v uuid;
begin
  insert into public.reservation_change_requests (reservation_id, requested_by, kind, new_day) values (pg_temp.id(p_res), p_cust, 'reschedule', current_date + p_day) returning id into v;
  perform pg_temp.login_as((select provider_id from public.product_reservations where id = pg_temp.id(p_res)));
  perform public.provider_respond_reservation_change(v, 'approve');
  perform pg_temp.logout();
end $$;
select pg_temp.product(:'p', 'P'); select pg_temp.product(:'q', 'Q');

-- 1. 자동 거절
select pg_temp.book('held', 'P', :'a', 10, 'accepted');
select pg_temp.book('w2', 'P', :'c', 20, 'requested', 10);
select pg_temp.book('w1', 'P', :'b', 20, 'requested', 60);
select pg_temp.book('w3', 'Q', :'b', 20, 'requested', 90);
select pg_temp.book('w4', 'P', :'b', 21, 'requested', 90);
select pg_temp.move('held', :'a', 20);
select is(pg_temp.st('w1') || ',' || pg_temp.st('w2'), 'declined,declined', '날짜 변경으로 마감되면 그날 기다리던 요청이 거절된다');
select is((select string_agg(target_id::text, ',' order by (after ->> 'order')::int) from public.audit_logs where action = 'reservation.auto_decline'), pg_temp.id('w1') || ',' || pg_temp.id('w2'), '먼저 요청한 순서로 처리하고 기록한다');
select is((select count(*)::int from public.audit_logs where action = 'reservation.auto_decline' and after ->> 'moved_reservation_id' = pg_temp.id('held')::text and reason <> ''), 2, '어떤 예약 때문인지와 사유가 기록에 남는다');
select is(pg_temp.st('w3') || ',' || pg_temp.st('w4'), 'requested,requested', '다른 메이트나 다른 날짜의 요청은 그대로다');
select is((select count(*)::int from public.notifications where kind = 'reservation.declined' and user_id in (:'b', :'c') and body like '%날짜가 바뀌면서%'), 2, '고객마다 사유를 한 번 알린다');
select is((select provider_note from public.product_reservations where id = pg_temp.id('w1')), '다른 예약의 날짜가 바뀌면서 이 날짜가 마감되었어요', '내 예약 화면에서도 사유를 볼 수 있다');
select is((select title from public.notifications where kind = 'reservation.waiting_closed' and user_id = :'p'), '기다리던 요청 2건이 자동으로 거절되었어요', '메이트에게도 알린다');
select is((select count(*)::int from public.notifications where kind = 'reservation.declined' and body like '%고객%'), 0, '다른 고객의 이름은 알리지 않는다');

-- 자리가 남아 있으면 거절하지 않는다
update public.provider_profiles set daily_capacity = 2 where user_id = :'p';
select pg_temp.book('held2', 'P', :'a', 11, 'accepted'); select pg_temp.book('w5', 'P', :'b', 22, 'requested');
select pg_temp.move('held2', :'a', 22);
select is(pg_temp.st('w5'), 'requested', '하루 예약 가능 수가 남아 있으면 기다리는 요청은 그대로다');
-- 결제를 기다리는 예약 때문에 찬 날은 거절하지 않는다
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, payment_due_at)
values (pg_temp.id('P'), pg_temp.id('Pv'), :'p', :'c', current_date + 23, '상품 P', 'awaiting_payment', now() + interval '1 day');
select pg_temp.book('held3', 'P', :'a', 12, 'accepted');
alter table public.product_reservations disable trigger product_reservations_guard_request_day;
select pg_temp.book('w6', 'P', :'b', 23, 'requested');
alter table public.product_reservations enable trigger product_reservations_guard_request_day;
select pg_temp.move('held3', :'a', 23);
select is(pg_temp.st('w6'), 'requested', '결제를 기다리는 예약이 있으면 아직 거절하지 않는다');
select throws_ok(format($$ select pg_temp.book('late', 'P', %L, 23, 'requested') $$, :'q'), '22023', '방금 마감된 날짜예요. 다른 날짜를 골라 주세요', '마감된 날에는 요청이 들어올 수 없다');
update public.provider_profiles set daily_capacity = 1 where user_id = :'p';

-- 2. 취소된 확정 예약 신고
select pg_temp.book('pc', 'P', :'a', 14, 'accepted'); select pg_temp.book('ac', 'P', :'a', 15, 'accepted'); select pg_temp.book('cc', 'P', :'a', 16, 'accepted');
select pg_temp.login_as(:'p');
select public.provider_cancel_reservation(pg_temp.id('pc'), '개인 사정으로 취소합니다');
select pg_temp.login_as(:'adm', 'aal2');
select public.admin_cancel_reservation(pg_temp.id('ac'), '운영 사정으로 취소합니다');
select pg_temp.logout();
insert into public.reservation_change_requests (reservation_id, requested_by, kind) values (pg_temp.id('cc'), :'a', 'cancel') returning id as ccr \gset
select pg_temp.login_as(:'p');
select public.provider_respond_reservation_change(:'ccr', 'approve');
select pg_temp.logout();
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, payment_due_at)
values (pg_temp.id('P'), pg_temp.id('Pv'), :'p', :'a', current_date + 17, '상품 P', 'awaiting_payment', now() + interval '1 day') returning id as un \gset
select pg_temp.login_as(:'p');
select public.provider_cancel_reservation(:'un', '개인 사정으로 취소합니다');
select throws_ok($$ select public.open_reservation_dispute(pg_temp.id('pc'), 'other', '메이트가 신고해 봅니다 열 자') $$, '22023', '확정된 예약만 신고할 수 있어요', '취소된 예약은 고객만 신고할 수 있다');
select pg_temp.login_as(:'a');
select is((select count(*)::int from public.my_dispute_windows() where is_open and until = (now() at time zone 'Asia/Seoul')::date + 30), 2, '메이트·운영팀이 취소한 확정 예약에만 30일 기한이 생긴다');
select lives_ok($$ select public.open_reservation_dispute(pg_temp.id('pc'), 'other', '갑자기 취소되어 신고합니다') $$, '메이트가 취소한 예약을 신고할 수 있다');
select lives_ok($$ select public.open_reservation_dispute(pg_temp.id('ac'), 'other', '운영팀 취소를 신고합니다 열 자') $$, '운영팀이 취소한 예약을 신고할 수 있다');
select throws_ok($$ select public.open_reservation_dispute(pg_temp.id('pc'), 'other', '한 번 더 신고해 봅니다 중복') $$, '22023', '이미 접수한 신고가 처리 중이에요', '처리 중에는 또 신고할 수 없다');
select throws_ok($$ select public.open_reservation_dispute(pg_temp.id('cc'), 'other', '내가 취소한 예약을 신고합니다') $$, '22023', '확정된 예약만 신고할 수 있어요', '고객이 요청해 취소한 예약은 대상이 아니다');
select throws_ok(format($$ select public.open_reservation_dispute(%L, 'other', '결제 전 취소를 신고합니다 열 자') $$, :'un'), '22023', '확정된 예약만 신고할 수 있어요', '확정 전에 취소된 예약은 대상이 아니다');
select pg_temp.login_as(:'b');
select throws_ok($$ select public.open_reservation_dispute(pg_temp.id('pc'), 'other', '남의 예약을 신고해 봅니다') $$, 'P0002', null, '남의 예약은 신고할 수 없다');
select is((select count(*)::int from public.my_dispute_windows()), 0, '남의 기한은 보이지 않는다');
select pg_temp.logout();
update public.product_disputes set status = 'dismissed', handled_at = now(), admin_note = '시험' where reservation_id in (pg_temp.id('pc'), pg_temp.id('ac'));
-- 감사 기록은 고칠 수 없으므로 시험에서만 잠깐 푼다
set local session_replication_role = replica;
update public.audit_logs set created_at = (((now() at time zone 'Asia/Seoul')::date - 30) + time '00:00') at time zone 'Asia/Seoul' where target_id = pg_temp.id('pc') and action = 'reservation.provider_cancel';
update public.audit_logs set created_at = (((now() at time zone 'Asia/Seoul')::date - 31) + time '23:59') at time zone 'Asia/Seoul' where target_id = pg_temp.id('ac') and action = 'reservation.admin_cancel';
set local session_replication_role = origin;
select pg_temp.login_as(:'a');
select lives_ok($$ select public.open_reservation_dispute(pg_temp.id('pc'), 'other', '30일째 되는 날 신고합니다') $$, '30일째 되는 날까지 신고할 수 있다');
select throws_ok($$ select public.open_reservation_dispute(pg_temp.id('ac'), 'other', '31일째 되는 날 신고합니다') $$, '22023', '취소된 예약은 취소 후 30일까지만 신고할 수 있어요', '31일째부터는 신고할 수 없다');
select is((select is_open from public.my_dispute_windows() where reservation_id = pg_temp.id('ac')), false, '기간이 지난 것도 화면에서 안내할 수 있다');
select pg_temp.logout();

-- 3. 분쟁 대화 열람
insert into public.reservation_messages (reservation_id, sender_id, body) values (pg_temp.id('pc'), :'a', '첫 말 010-1234-5678 a@b.com'), (pg_temp.id('pc'), :'p', '둘째 말'), (pg_temp.id('cc'), :'a', '다른 예약의 말');
select id as d from public.product_disputes where reservation_id = pg_temp.id('pc') and status = 'open' \gset
select id as done from public.product_disputes where reservation_id = pg_temp.id('ac') \gset
select pg_temp.login_as(:'adm', 'aal2');
select throws_like(format($$ select public.admin_open_dispute_chat(%L, '분쟁 확인을 위해') $$, :'d'), '%꺼져 있습니다', '처음에는 꺼져 있다');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action = 'dispute.chat_view'), 0, '열리지 않았으면 기록도 없다');
update public.app_settings set dispute_chat_enabled = true where id; -- 시험에서만 켠다 (끝나면 되돌린다)
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.admin_open_dispute_chat(%L, '분쟁 확인을 위해') $$, :'d'), '42501', null, '회원은 열 수 없다');
select pg_temp.login_as(:'adm');
select throws_ok(format($$ select public.admin_open_dispute_chat(%L, '분쟁 확인을 위해') $$, :'d'), '42501', null, '2단계 인증 전에는 열 수 없다');
select pg_temp.login_as(:'adm', 'aal2');
select throws_ok(format($$ select public.admin_open_dispute_chat(%L, ' 짧음 ') $$, :'d'), '22023', null, '사유가 있어야 한다');
select throws_ok(format($$ select public.admin_open_dispute_chat(%L, '분쟁 확인을 위해') $$, :'done'), '22023', null, '끝난 분쟁은 열 수 없다');
select throws_ok($$ select public.admin_open_dispute_chat(pg_temp.id('cc'), '분쟁 확인을 위해') $$, 'P0002', null, '예약 번호로는 열 수 없다');
select public.admin_open_dispute_chat(:'d', '분쟁 확인을 위해') as chat \gset
select is((select string_agg(m ->> 'from' || ':' || (m ->> 'body'), '|' order by n) from jsonb_array_elements(:'chat'::jsonb -> 'messages') with ordinality t(m, n)), 'customer:첫 말 [전화번호 가림] [이메일 가림]|provider:둘째 말', '그 예약의 대화만 시간 순서로, 연락처를 가리고 보여 준다');
select throws_ok('select * from public.reservation_messages', '42501', null, '대화 표를 직접 보는 것은 여전히 막혀 있다');
select pg_temp.logout();
select is((select actor_id || '|' || reason from public.audit_logs where action = 'dispute.chat_view' and target_id = :'d'), :'adm' || '|분쟁 확인을 위해', '누가 왜 언제 열었는지 남는다');
select pg_temp.grant_role_direct(:'p', 'admin');
select pg_temp.login_as(:'p', 'aal2');
select throws_ok(format($$ select public.admin_open_dispute_chat(%L, '분쟁 확인을 위해') $$, :'d'), '42501', null, '당사자인 관리자는 열 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
