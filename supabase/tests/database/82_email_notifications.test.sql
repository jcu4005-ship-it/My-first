-- 이메일 알림: 기본 꺼짐, 대기줄, 중복·재시도·만료, 권한. 빠져 있던 사이트 안 알림 2가지
-- 대상: public.notification_emails, public.email_preferences
begin;
\ir _helpers.psql
select no_plan();

select pg_temp.create_member('mail-a@test.local', '메일가') as a \gset
select pg_temp.create_member('mail-b@test.local', '메일나') as b \gset
select pg_temp.create_member('mail-adm@test.local', '메일관리') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
create function pg_temp.n(p_user uuid, p_kind text) returns void language sql as $$ select private.notify(p_user, p_kind, '제목', '010-1234-5678 사유', '/me') $$;
create function pg_temp.st(p_user uuid, p_kind text) returns text language sql security definer as $$ select string_agg(status || coalesce(':' || error, ''), ',' order by id) from public.notification_emails where user_id = p_user and kind = p_kind $$;

-- 꺼져 있을 때
select is((select email_notifications_enabled from public.app_settings where id), false, '이메일 알림은 처음에 꺼져 있다');
select pg_temp.n(:'a', 'reservation.accepted');
select is((select count(*)::int from public.notification_emails), 0, '꺼져 있으면 대기줄에 쌓이지 않는다');
select is((select count(*)::int from public.notifications where user_id = :'a'), 1, '사이트 안 알림은 그대로 간다');

-- 권한
select pg_temp.login_as(:'a');
select throws_ok('select * from public.notification_emails', '42501', null, '회원은 대기줄을 볼 수 없다');
select throws_ok('select * from public.email_preferences', '42501', null, '회원은 설정 표를 직접 볼 수 없다');
select throws_ok('select * from public.claim_notification_emails(10, 90)', '42501', null, '회원은 메일을 가져갈 수 없다');
select throws_ok($$ select public.finish_notification_email(1, 'sent') $$, '42501', null, '회원은 결과를 적을 수 없다');
select throws_ok($$ select public.admin_set_email_notifications(true, '켜 봅니다') $$, '42501', null, '회원은 켤 수 없다');
select throws_ok('select * from public.admin_email_log()', '42501', null, '회원은 발송 기록을 볼 수 없다');
select pg_temp.login_as(:'adm');
select throws_ok($$ select public.admin_set_email_notifications(true, '켜 봅니다') $$, '42501', null, '2단계 인증 전의 관리자도 켤 수 없다');
select pg_temp.login_as(:'adm', 'aal2');
select throws_ok($$ select public.admin_set_email_notifications(true, '') $$, '22023', null, '사유가 있어야 한다');
select lives_ok($$ select public.admin_set_email_notifications(true, '시험으로 켭니다') $$, '관리자는 켤 수 있다');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action = 'settings.email' and actor_id = :'adm'), 1, '켠 기록이 남는다');
select is((select count(*)::int from public.notification_emails), 0, '켜기 전의 알림을 뒤늦게 보내지 않는다');

-- 종류별
select pg_temp.n(:'a', 'reservation.accepted'); select pg_temp.n(:'a', 'review.created'); select pg_temp.n(:'a', 'reservation.change_withdrawn');
select pg_temp.n(:'a', 'chat.message'); select pg_temp.n(:'a', 'event_plan.invited'); select pg_temp.n(:'a', 'event_plan.responded');
select is((select string_agg(kind, ',' order by id) from public.notification_emails where user_id = :'a'), 'reservation.accepted,chat.message,event_plan.invited', '정한 종류만, 안내는 하루 하나만 쌓인다');
select is((select next_at - created_at from public.notification_emails where kind = 'chat.message'), interval '10 minutes', '대화는 10분 기다린다');
select is((select (next_at at time zone 'Asia/Seoul')::time from public.notification_emails where kind = 'event_plan.invited'), time '09:00', '안내는 아침 9시에');
select is((select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'notification_emails' and column_name in ('email', 'address', 'title', 'body')), 0, '주소와 본문을 복사해 두지 않는다');

-- 가져가기와 결과
select pg_temp.login_service();
select results_eq('select kind, address, attempt from public.claim_notification_emails(10, 90)', $$ values ('reservation.accepted', 'mail-a@test.local', 1) $$, '때가 된 것만 주소와 함께 준다');
select is_empty('select * from public.claim_notification_emails(10, 90)', '보내는 중인 것을 또 주지 않는다');
select pg_temp.logout();
select id as e1 from public.notification_emails where kind = 'reservation.accepted' \gset
select public.finish_notification_email(:e1, 'retry', null, 'http_500');
select is((select (status, error, next_at - now())::text from public.notification_emails where id = :e1), (select ('pending'::text, 'http_500'::text, interval '1 minute')::text), '첫 실패는 1분 뒤 다시');
update public.notification_emails set status = 'sending', attempts = 5 where id = :e1;
select public.finish_notification_email(:e1, 'retry', null, 'http_500');
select is((select status from public.notification_emails where id = :e1), 'failed', '다섯 번째 실패에서 멈춘다');
select public.finish_notification_email(:e1, 'sent', 'x');
select is((select status from public.notification_emails where id = :e1), 'failed', '끝난 것은 다시 바뀌지 않는다');

-- 읽음, 멈춤, 만료, 하루 한도, 받을 사람 없음
update public.notifications set read_at = now() where user_id = :'a' and kind = 'chat.message';
update public.notification_emails set next_at = now() - interval '1 second' where kind = 'chat.message';
select is_empty('select * from public.claim_notification_emails(10, 90)', '먼저 읽었으면 보내지 않는다');
select is(pg_temp.st(:'a', 'chat.message'), 'skipped:already_read', '읽어서 뺀 것으로 남는다');
select pg_temp.n(:'b', 'quote.proposed'); select pg_temp.n(:'b', 'quote.accepted'); select pg_temp.n(:'b', 'support_reply');
select is((select count(*)::int from public.claim_notification_emails(10, 2)), 1, '하루 한도까지만 준다 (오늘 이미 1통)');
update public.notification_emails set claimed_at = now() - interval '11 minutes' where user_id = :'b' and status = 'sending';
select is((select max(attempt) from public.claim_notification_emails(10, 90)), 2, '보내다가 멈춘 것은 10분 뒤 다시 준다');
update public.notification_emails set expires_at = now(), status = 'pending' where kind = 'quote.accepted';
select count(*) from public.claim_notification_emails(10, 90);
select is(pg_temp.st(:'b', 'quote.accepted'), 'failed:expired', '하루가 지나면 멈춘다');
update public.profiles set status = 'suspended' where id = :'b';
select pg_temp.n(:'b', 'reservation.declined');
select count(*) from public.claim_notification_emails(10, 90);
select is(pg_temp.st(:'b', 'reservation.declined'), 'skipped:no_recipient', '이용할 수 없는 계정에는 보내지 않는다');

-- 안내 메일 끄기
select pg_temp.login_as(:'a');
select is(public.my_guide_mail(), true, '안내 메일은 처음에 켜져 있다');
select public.set_my_guide_mail(false);
select is(public.my_guide_mail(), false, '끌 수 있다');
select pg_temp.logout();
select is(pg_temp.st(:'a', 'event_plan.invited'), 'skipped:opted_out', '기다리던 안내도 빠진다');
select pg_temp.n(:'a', 'event_plan.invited'); select pg_temp.n(:'a', 'reservation.declined');
select is(pg_temp.st(:'a', 'event_plan.invited'), 'skipped:opted_out', '새 안내는 쌓이지 않는다');
select is(pg_temp.st(:'a', 'reservation.declined'), 'pending', '거래에 필요한 메일은 계속 간다');

-- 대기줄이 고장 나도 알림과 예약은 실패하지 않는다
alter table public.notification_emails add constraint broken check (kind <> 'dispute.closed');
select lives_ok(format($$ select pg_temp.n(%L, 'dispute.closed') $$, :'a'), '대기줄 오류가 알림을 막지 않는다');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'dispute.closed'), 1, '사이트 안 알림은 남는다');

-- 끄기
select pg_temp.login_as(:'adm', 'aal2');
select public.admin_set_email_notifications(false, '시험이 끝나 끕니다');
select is((select count(*)::int from public.admin_email_log() where status = 'pending'), 0, '끄면 기다리던 메일도 보내지 않는다');
select pg_temp.logout();

-- 빠져 있던 사이트 안 알림
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '메일 메이트');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee') returning id as p \gset
insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
values (:'p', 1, '메일 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 1000, '7일 전까지') returning id as v \gset
update public.profiles set status = 'active' where id = :'b';
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'p', :'v', :'a', :'b', current_date + 30, '메일 상품', 'accepted', now()) returning id as r \gset
insert into public.reservation_change_requests (reservation_id, requested_by, kind) values (:'r', :'b', 'cancel') returning id as c \gset
select pg_temp.login_as(:'b');
select public.customer_withdraw_reservation_change(:'c');
select public.open_reservation_dispute(:'r', 'other', '연락이 닿지 않아 신고합니다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'reservation.change_withdrawn' and title like '%취소 요청을 거둬들였어요'), 1, '거둬들인 요청을 메이트에게 알린다');
select id as d from public.product_disputes where reservation_id = :'r' \gset
select pg_temp.login_as(:'a');
select public.respond_reservation_dispute(:'d', '그날 바로 답했습니다');
select pg_temp.logout();
select is((select string_agg(kind, ',' order by kind) from public.notifications where kind like '%statement'), 'admin.dispute_statement,dispute.statement', '상대방 의견을 신고한 사람과 관리자에게 알린다');
select is((select count(*)::int from public.notifications where kind like '%statement' and body like '%답했습니다%'), 0, '알림에 의견 내용을 옮기지 않는다');
insert into public.reservation_change_requests (reservation_id, requested_by, kind) values (:'r', :'b', 'cancel');
select pg_temp.login_as(:'a');
select public.provider_cancel_reservation(:'r', '개인 사정으로 취소합니다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'reservation.change_withdrawn' and title like '고객이%'), 1, '예약이 취소되며 정리된 요청은 따로 알리지 않는다');

select * from finish();
rollback;
