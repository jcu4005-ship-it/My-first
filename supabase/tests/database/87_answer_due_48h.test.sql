-- 48시간 답변 기한: 기한 계산, 표시, 기한 뒤 답 막기, 자동 마감과 양쪽 알림, 이미 기다리던 요청 (D-078)
-- 대상 테이블: public.product_reservations
begin;
\ir _helpers.psql
select plan(54);
update public.app_settings set answer_deadline_enabled = true where id;

create function pg_temp.kst(p text) returns timestamptz language sql as $$ select p::timestamp at time zone 'Asia/Seoul' $$;
-- 1) 기한 계산 (행사 2027-05-10, 전날 오후 6시 = 2027-05-09 18:00)
select is(private.answer_due(pg_temp.kst('2027-01-02 11:00'), '2027-05-10'), pg_temp.kst('2027-01-04 11:00'), '행사가 멀면 요청한 때부터 48시간');
select is(private.answer_due(pg_temp.kst('2027-05-07 18:00'), '2027-05-10'), pg_temp.kst('2027-05-09 18:00'), '꼭 48시간 전이면 둘이 같다');
select is(private.answer_due(pg_temp.kst('2027-05-08 15:00'), '2027-05-10'), pg_temp.kst('2027-05-09 18:00'), '행사가 48시간보다 가까우면 행사 전날 오후 6시까지');
select is(private.answer_due(pg_temp.kst('2027-05-09 17:00'), '2027-05-10'), pg_temp.kst('2027-05-09 19:00'), '전날 오후 6시가 2시간도 안 남았으면 요청한 때부터 2시간');
select is(private.answer_due(pg_temp.kst('2027-05-10 09:00'), '2027-05-10'), pg_temp.kst('2027-05-10 11:00'), '행사 당일 요청도 2시간');
select is(private.answer_due(pg_temp.kst('2027-05-10 23:30'), '2027-05-10'), pg_temp.kst('2027-05-11 00:00'), '행사 당일을 넘기지 않는다');
select is(private.answer_deadline(pg_temp.kst('2027-05-09 18:00'), '2027-05-10'), pg_temp.kst('2027-05-09 18:00'), '결제가 꺼져 있으면 정한 기한 그대로');
update public.app_settings set test_payments_enabled = true where id;
select is(private.answer_deadline(pg_temp.kst('2027-05-09 18:00'), '2027-05-10'), pg_temp.kst('2027-05-09 16:00'), '결제를 받으면 결제할 2시간을 남겨 오후 4시까지');
select is(private.answer_deadline(pg_temp.kst('2027-01-04 11:00'), '2027-05-10'), pg_temp.kst('2027-01-04 11:00'), '결제를 받아도 행사가 멀면 그대로');
update public.app_settings set test_payments_enabled = false where id;

-- 2) 자료
select pg_temp.create_member('wa@test.local', 'wwProvA') as a \gset
select pg_temp.create_member('wb@test.local', 'wwProvB') as b \gset
select pg_temp.create_member('wc@test.local', 'wwCustC') as c \gset
insert into public.provider_profiles (user_id, category_slug, display_name, slug) values (:'a', 'emcee', '박사회', 'w-a');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'a', 'individual', '1000000009', '박사회', '박사회', '서울특별시 강남구 1', '서울', '서비스업', :'a' || '/biz.pdf', :'a');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id as pa, slug as sa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
values (:'pa', 1, '사회 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울,경기}', 100000, '행사 7일 전까지 취소 가능');
select id as va from public.product_versions where product_id = :'pa' \gset
update public.product_versions set status = 'submitted', submitted_at = now() where id = :'va';
update public.product_versions set status = 'approved', reviewed_at = now() where id = :'va';
update public.products set published_version_id = :'va' where id = :'pa';
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_availability (product_id, day, state) select :'pa', :'today'::date + g, 'open' from generate_series(10, 20) g;
create function pg_temp.ask(p_ago interval, p_plus integer, p_title text) returns uuid language sql as $$
  insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, starting_price, requested_at)
  select product_id, id, (select provider_id from public.products where id = product_id), (select id from public.profiles where nickname = 'wwCustC'),
         (now() at time zone 'Asia/Seoul')::date + p_plus, p_title, starting_price, now() - p_ago from public.product_versions where title = '사회 상품' returning id;
$$;

-- 3) 요청하면 기한이 생기고 고객과 메이트에게 같은 값이 보인다
select pg_temp.login_as(:'c');
select public.customer_request_reservation(:'sa', :'today'::date + 10, '{}', '') as r1 \gset
select is((select answer_due_at from public.my_reservations() where id = :'r1'), now() + interval '48 hours', '고객에게 48시간 기한이 보인다');
select is((select category_slug || '/' || event_type_slug || '/' || provider_slug || '/' || array_to_string(regions, ',') from public.my_reservations() where id = :'r1'), 'emcee/wedding/w-a/서울,경기', '비슷한 메이트를 찾을 직군과 지역을 받는다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is((select answer_due_at from public.provider_reservations() where id = :'r1'), now() + interval '48 hours', '메이트에게도 같은 기한이 보인다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select is((select count(*)::int from public.my_reservations()) + (select count(*)::int from public.provider_reservations()), 0, '다른 회원에게는 보이지 않는다');
select pg_temp.logout();
select throws_ok(format($$ update public.product_reservations set answer_due_at = now() + interval '9 days' where id = %L $$, :'r1'), '23514', null, '기한은 나중에 바꿀 수 없다');
select throws_ok(format($$ update public.product_reservations set expired_at = now() where id = %L $$, :'r1'), '23514', null, '답을 기다리는 요청에는 마감 기록을 남길 수 없다');

-- 4) 기한이 지나면 정리 전이라도 답할 수 없다
select pg_temp.ask('48 hours', 11, '꼭 지난 요청') as late \gset
select pg_temp.ask('47 hours 59 minutes', 12, '1분 남은 요청') as close_call \gset
select pg_temp.ask('47 hours', 13, '거절할 요청') as no \gset
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'accept', '') $$, :'late'), '22023', '답변 기한이 지나 마감된 요청입니다', '기한이 지나면 수락할 수 없다');
select throws_ok(format($$ select public.provider_respond_reservation(%L, 'decline', '') $$, :'late'), '22023', '답변 기한이 지나 마감된 요청입니다', '기한이 지나면 거절도 할 수 없다');
select is(public.provider_respond_reservation(:'close_call', 'accept', ''), 'accepted', '1분 남았으면 수락할 수 있다');
select is(public.provider_respond_reservation(:'no', 'decline', '일정이 있습니다'), 'declined', '기한 안에는 거절할 수 있다');
select pg_temp.logout();

-- 5) 자동 마감: 기한이 지난 것만, 한 번만, 양쪽에 알린다
select is(private.expire_stale_reservations(), 1, '기한이 지난 한 건만 마감된다');
select is((select status || '/' || (expired_at is not null)::text from public.product_reservations where id = :'late'), 'declined/true', '자동으로 마감된 것으로 남는다');
select is((select status from public.product_reservations where id = :'r1'), 'requested', '기한이 남은 요청은 그대로');
select is((select status from public.product_reservations where id = :'close_call'), 'accepted', '수락한 예약은 그대로');
select is((select expired_at from public.product_reservations where id = :'no'), null, '메이트가 거절한 것은 자동 마감으로 세지 않는다');
select is((select link from public.notifications where user_id = :'c' and kind = 'reservation.expired'), '/me/reservations#r-' || :'late', '고객 알림은 그 요청으로 이어진다');
select is((select link from public.notifications where user_id = :'a' and kind = 'reservation.answer_missed'), '/provider/reservations?tab=past#r-' || :'late', '메이트에게도 알린다');
select is((select count(*)::int from public.audit_logs where action = 'reservation.expire' and target_id = :'late' and actor_kind = 'system'), 1, '감사 기록이 남는다');
select is(private.expire_stale_reservations(), 0, '다시 돌려도 더 마감하지 않는다');
select is((select count(*)::int from public.notifications where kind in ('reservation.expired', 'reservation.answer_missed')), 2, '알림도 한 번씩만 간다');
select pg_temp.login_as(:'c');
select is((select (expired_at is not null)::text || '/' || (answer_due_at is null)::text from public.my_reservations() where id = :'late'), 'true/true', '고객 화면에서 마감을 알 수 있고 기한은 사라진다');
select lives_ok(format($$ select public.customer_request_reservation(%L, %L, '{}', '') $$, :'sa', :'today'::date + 11), '마감된 날짜로 다시 요청할 수 있다');
select pg_temp.logout();
select throws_ok(format($$ update public.product_reservations set expired_at = null where id = %L $$, :'late'), '23514', null, '마감 기록은 지울 수 없다');

-- 6) 결제를 받는 환경: 화면의 기한까지는 수락되고, 결제할 2시간이 안 남으면 마감된다
update public.app_settings set test_payments_enabled = true where id;
select is((select count(*)::int from generate_series(0, 5) g where (private.payment_cutoff(:'today'::date + g) - interval '2 hours' < now()) is distinct from (private.answer_deadline(now() + interval '48 hours', :'today'::date + g) < now())), 0, '결제할 수 없는 때와 답변 기한이 어긋나지 않는다');
select is(private.expire_stale_reservations(), 0, '행사가 먼 요청은 결제를 받아도 마감되지 않는다');
update public.app_settings set test_payments_enabled = false where id;

-- 7) 권한
select function_privs_are('private', 'expire_stale_reservations', '{}'::text[], 'authenticated', '{}'::text[], '회원은 마감 작업을 부를 수 없다');
select function_privs_are('public', 'my_reservations', '{}'::text[], 'anon', '{}'::text[], '비로그인은 내 예약을 부를 수 없다');
select function_privs_are('public', 'provider_reservations', '{text}'::text[], 'anon', '{}'::text[], '비로그인은 받은 예약을 부를 수 없다');
select function_privs_are('public', 'provider_reservations', '{text}'::text[], 'authenticated', '{EXECUTE}'::text[], '회원은 받은 예약을 부를 수 있다');
select is((select schedule from cron.job where jobname = 'roundi-expire-stale-reservations'), '*/5 * * * *', '5분마다 확인한다');


-- 8) 켜고 끄기: 꺼진 채로 시작하고, 새 예약 요청 메일이 도착한 기록이 있어야 켤 수 있다
select is((select column_default from information_schema.columns where table_schema = 'public' and table_name = 'app_settings' and column_name = 'answer_deadline_enabled'), 'false', '운영에 반영해도 꺼진 채로 시작한다');
update public.app_settings set answer_deadline_enabled = false, email_notifications_enabled = false where id;
select pg_temp.create_member('wadm@test.local', 'wwAdm') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
select pg_temp.ask('3 days', 17, '켜기 전부터 기다린 요청') as waiting \gset
select pg_temp.login_as(:'c');
select is((select answer_due_at from public.my_reservations() where id = :'waiting'), null, '꺼져 있으면 기한을 보여 주지 않는다');
select throws_ok($$ select public.admin_set_answer_deadline(true, '켜 보기 시험') $$, '42501', null, '회원은 켤 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'adm');
select throws_ok($$ select public.admin_set_answer_deadline(true, '켜 보기 시험') $$, '42501', null, '2단계 인증 전 관리자도 켤 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'adm', 'aal2');
select throws_ok($$ select public.admin_set_answer_deadline(true, '켜 보기 시험') $$, '22023', '이메일 알림을 먼저 켜 주세요', '이메일이 꺼져 있으면 켤 수 없다');
select pg_temp.logout();
update public.app_settings set email_notifications_enabled = true where id;
select pg_temp.ask('0 hours', 18, '메일을 만들 요청') as mail \gset
insert into public.notifications (user_id, kind, title, body, link) values (:'a', 'reservation.requested', '새 예약 요청', '시험', '/provider/reservations');
update public.notification_emails set status = 'sent', sent_at = now() where kind = 'reservation.requested';
select pg_temp.login_as(:'adm', 'aal2');
select throws_ok($$ select public.admin_set_answer_deadline(true, '켜 보기 시험') $$, '22023', null, '보내기만 하고 도착하지 않았으면 켤 수 없다');
select is((select delivered_at from public.admin_answer_deadline_ready()), null, '도착 기록이 없다고 알려 준다');
select pg_temp.logout();
update public.notification_emails set delivery = 'delivered', delivery_at = now() where kind = 'reservation.requested';
select pg_temp.login_as(:'adm', 'aal2');
select throws_ok($$ select public.admin_set_answer_deadline(true, '짧') $$, '22023', null, '사유를 적어야 한다');
select lives_ok($$ select public.admin_set_answer_deadline(true, '도착 확인 후 켜기') $$, '도착한 기록이 있으면 켤 수 있다');
select pg_temp.logout();
select is((select answer_due_at from public.product_reservations where id = :'waiting'), now() + interval '48 hours', '이미 기다리던 요청은 켠 때부터 48시간');
select is(private.expire_stale_reservations(), 0, '켠 순간 바로 닫히는 요청은 없다');
select is((select count(*)::int from public.audit_logs where action = 'settings.answer_deadline' and actor_id = :'adm'), 1, '켠 기록이 남는다');
update public.app_settings set email_notifications_enabled = false where id;
select is(public.answer_deadline_on(), false, '이메일 알림을 끄면 답변 기한도 함께 꺼진다');
select function_privs_are('public', 'admin_set_answer_deadline', '{boolean,text}'::text[], 'anon', '{}'::text[], '비로그인은 부를 수 없다');
select function_privs_are('public', 'answer_deadline_on', '{}'::text[], 'anon', '{EXECUTE}'::text[], '켜져 있는지는 누구나 볼 수 있다');

select * from finish();
rollback;
