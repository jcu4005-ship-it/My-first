-- 이메일 안전장치(시도 5번, 하루 한도, 반송), 연락처 우회, 판매가 멈춘 상품의 문의
-- 대상: public.notification_email_days, public.email_blocks, public.inquiry_block_days
begin;
\ir _helpers.psql
select no_plan();
select pg_temp.create_member('sf-p@test.local', '안전메이트') as p \gset
select pg_temp.create_member('sf-t@test.local', '안전팀원') as t \gset
select pg_temp.create_member('sf-a@test.local', '안전가') as a \gset
select pg_temp.create_member('sf-b@test.local', '안전나') as b \gset
select pg_temp.create_member('sf-adm@test.local', '안전운영') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'p', 'emcee', '문의 메이트'), (:'t', 'emcee', '팀원 메이트');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'p', 'individual', '8123456790', 'P', 'P', '서울특별시 강남구 1', '서울', '서비스업', :'p' || '/biz.pdf', :'adm');
create table pg_temp.prod (n integer, id uuid, v uuid, slug text);
grant select on pg_temp.prod to authenticated, service_role;
do $$
declare v_p uuid; v_v uuid; v_s text; v_u uuid := (select id from public.profiles where nickname = '안전메이트');
begin
  for i in 1..4 loop
    insert into public.products (provider_id, category_slug) values (v_u, 'emcee') returning id, slug into v_p, v_s;
    insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
    values (v_p, 1, '상품 ' || i, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 1000, '7일 전까지') returning id into v_v;
    update public.product_versions set status = 'submitted', submitted_at = now() where id = v_v;
    update public.product_versions set status = 'approved', reviewed_at = now() where id = v_v;
    update public.products set published_version_id = v_v where id = v_p;
    insert into public.product_availability (product_id, day, state) values (v_p, current_date + 20, 'open');
    insert into pg_temp.prod values (i, v_p, v_v, v_s);
  end loop;
end $$;
create function pg_temp.s(i integer) returns text language sql as $$ select slug from pg_temp.prod where n = i $$;
update public.app_settings set email_notifications_enabled = true where id;
create function pg_temp.mail(p_user uuid, p_kind text) returns bigint language plpgsql security definer as $$
declare v bigint; begin perform private.notify(p_user, p_kind, '제목', '', '/me'); select max(id) into v from public.notification_emails where user_id = p_user and kind = p_kind; return v; end $$;
create function pg_temp.row(p_id bigint) returns text language sql security definer as $$ select status || ':' || attempts || ':' || coalesce(error, '') from public.notification_emails where id = p_id $$;
create function pg_temp.crash() returns void language sql security definer as $$ update public.notification_emails set claimed_at = now() - interval '11 minutes' where status = 'sending' $$;

-- 권한
select pg_temp.login_as(:'a');
select throws_ok('select * from public.email_blocks', '42501', null, '회원은 반송 목록을 볼 수 없다');
select throws_ok('select * from public.notification_email_days', '42501', null, '회원은 하루 시도 수를 볼 수 없다');
select throws_ok('select * from public.inquiry_block_days', '42501', null, '회원은 막은 횟수를 볼 수 없다');
select throws_ok($$ select public.record_email_event('x', 'bounced', 'sf-b@test.local') $$, '42501', null, '회원은 남의 주소를 반송으로 적을 수 없다');
select throws_ok($$ select public.record_inquiry_block('customer', 'phone') $$, '42501', null, '회원은 막은 횟수를 늘릴 수 없다');
select throws_ok('select * from public.admin_email_today()', '42501', null, '회원은 발송 상태를 볼 수 없다');
select throws_ok('select * from public.admin_inquiry_blocks()', '42501', null, '회원은 막은 횟수를 볼 수 없다 (함수)');
select pg_temp.logout();

-- 시도는 5번까지: 결과를 적지 못하고 계속 멈춰도
select pg_temp.mail(:'a', 'support_reply') as m1 \gset
do $$ begin for i in 1..12 loop perform public.claim_notification_emails(10, 1000); perform pg_temp.crash(); end loop; end $$;
select is(pg_temp.row(:m1), 'failed:5:gave_up', '열두 번 멈춰도 다섯 번에서 끝난다');
select throws_ok(format('update public.notification_emails set attempts = 6 where id = %s', :m1), '23514', null, '여섯 번째 시도는 저장되지 않는다');
select is((select tries from public.notification_email_days), 5, '하루 시도 수는 다시 보낸 것까지 모두 센다');

-- 한도: 알림 몫을 다 쓰면 멈추고, 서비스 한도를 넘으면 그날은 멈춘다
select pg_temp.mail(:'a', 'reservation.accepted') as m2 \gset
select pg_temp.mail(:'b', 'reservation.accepted') as m3 \gset
select is_empty('select * from public.claim_notification_emails(10, 5)', '알림 몫을 다 쓰면 기다린다 (나머지는 가입 메일 몫)');
select is(pg_temp.row(:m2), 'pending:0:', '기다리는 메일은 사라지지 않는다');
select is((select count(*)::int from public.claim_notification_emails(10, 50)), 2, '몫이 남으면 가져간다');
select public.finish_notification_email(:m2, 'quota', null, 'daily_quota_exceeded');
select public.finish_notification_email(:m3, 'release');
select is(pg_temp.row(:m2) || ' ' || pg_temp.row(:m3), 'pending:1:daily_quota_exceeded pending:0:', '한도를 넘으면 돌려놓고, 보내 보지 않은 것은 시도로 세지 않는다');
select is((select count(*)::int from public.notification_emails where id in (:m2, :m3) and (next_at at time zone 'UTC')::date = (now() at time zone 'UTC')::date + 1), 2, '다음 날 다시 보낸다');
update public.notification_emails set next_at = now() where id in (:m2, :m3);
select is_empty('select * from public.claim_notification_emails(10, 50)', '한도를 넘은 날에는 더 보내지 않는다');
select pg_temp.login_as(:'adm', 'aal2');
select is((select (tries, stopped, blocked)::text from public.admin_email_today()), '(6,t,0)', '관리자는 오늘 상태를 본다');
select pg_temp.logout();
update public.notification_email_days set stopped = false;

-- 반송
select count(*) from public.claim_notification_emails(10, 50);
select public.finish_notification_email(:m2, 'sent', 'prov-2'); select public.finish_notification_email(:m3, 'sent', 'prov-3');
select is((select delivery from public.notification_emails where id = :m2), null, '보냄과 도착은 다르다');
select pg_temp.login_service();
select public.record_email_event('prov-2', 'delivered', 'sf-a@test.local');
select public.record_email_event('prov-3', 'bounced', 'SF-B@test.local');
select public.record_email_event('prov-3', 'bounced', 'SF-B@test.local');
select public.record_email_event('prov-3', 'delivered', 'sf-b@test.local');
select public.record_email_event('unknown', 'bounced', 'nobody@test.local');
select pg_temp.logout();
select is((select string_agg(delivery, ',' order by id) from public.notification_emails where id in (:m2, :m3)), 'delivered,bounced', '같은 소식이 두 번 오거나 순서가 바뀌어도 반송은 반송이다');
select is((select count(*)::int from public.email_blocks), 1, '반송된 회원만 막고, 회원이 아닌 주소는 적지 않는다');
select is((select count(*)::int from public.email_blocks where address_hash like '%@%'), 0, '주소를 적어 두지 않는다');
select pg_temp.mail(:'b', 'support_reply') as m4 \gset
select count(*) from public.claim_notification_emails(10, 50);
select is(pg_temp.row(:m4), 'skipped:0:blocked', '반송된 주소에는 다시 보내지 않는다');
select pg_temp.login_as(:'adm', 'aal2');
select is((select string_agg(status || ':' || coalesce(delivery, '-'), ',' order by email_id) from public.admin_email_log()), 'failed:-,sent:delivered,sent:bounced,skipped:-', '관리자는 실패와 반송을 구분해서 본다');
select is((select blocked from public.admin_email_today()), 1, '막힌 주소 수');
select pg_temp.logout();
update auth.users set email = 'sf-b2@test.local' where id = :'b';
select pg_temp.mail(:'b', 'support_reply') as m5 \gset
select is((select address from public.claim_notification_emails(10, 50)), 'sf-b2@test.local', '주소를 바꾸면 다시 보낸다');
select public.finish_notification_email(:m5, 'sent', 'prov-5');
-- 계속 실패하면 관리자에게 하루 한 번
do $$ declare v bigint; begin for i in 1..7 loop
  v := pg_temp.mail((select id from public.profiles where nickname = '안전가'), 'quote.proposed');
  perform public.claim_notification_emails(10, 50); perform public.finish_notification_email(v, 'failed', null, 'http_422');
end loop; end $$;
select is((select count(*)::int from public.notifications where kind = 'admin.email_failing' and user_id = :'adm'), 1, '계속 실패하면 관리자에게 한 번 알린다');
select is((select count(*)::int from public.notification_emails where kind like 'admin.email%'), 0, '그 알림은 메일로 보내지 않는다');
update public.app_settings set email_notifications_enabled = true where id;

-- 연락처로 보이는 글
select is(private.contact_reason(t), 'phone', '전화번호: ' || t) from unnest(array['010-1234-5678', '010 1234 5678', '010/1234/5678', '01012345678', '０１０－１２３４－５６７８', '010a1234b5678', '010에 1234에 5678', '0 1 0 1 2 3 4 5 6 7 8', '공일공 일이삼사 오육칠팔', '010-일이삼사-5678', '+82 10-1234-5678', '02-123-4567', '1577-1234']) t;
select is(private.contact_reason(t), 'email', '이메일: ' || t) from unnest(array['a@b.com', 'abc [at] naver.com', 'abc 골뱅이 naver 점 com', 'a＠b.com']) t;
select is(private.contact_reason(t), 'messenger', '메신저: ' || t) from unnest(array['카톡 아이디 abc', '카톡 abc123', '카카오톡ID: abcd', 'instagram @abc_1', '오픈채팅으로 오세요', '카톡으로 연락 주세요']) t;
select is(private.contact_reason(t), 'link', '주소: ' || t) from unnest(array['https://x.kr', 'blog.naver.com/abc', 'www.abc.test', 'linktr.ee/abc']) t;
select is(private.contact_reason(t), null, '정상 질문: ' || t) from unnest(array['2027-01-10 오후 2시에 하객 300명', '예산 1000000원인데 가능할까요', '1월 10일 14:00, 12:30 둘 다 되나요? 2027-01-10 14:00', '하객 150~200명, 식대 62,000원이면 총 9,300,000원 맞나요?', '보정본을 카톡으로 보내 주시나요?', '인스타그램에 올릴 사진도 찍어 주시나요?', 'A라인 드레스 있나요? 라인이 예쁜 걸로요', '골뱅이무침도 메뉴에 있나요?', '1500-2000 사이로 가능할까요?', '카카오페이 결제 되나요? 1000000원', '4k 영상, 1.5시간, usb로 주시나요?', '전화 상담도 가능한가요?']) t;
select is(private.contact_reason(null), null, '빈 글은 걸리지 않는다');
select pg_temp.login_service();
select public.record_inquiry_block('customer', 'phone'); select public.record_inquiry_block('customer', 'phone'); select public.record_inquiry_block('provider', 'link');
select pg_temp.login_as(:'adm', 'aal2');
select is((select string_agg(reason || customer || provider, ',' order by reason) from public.admin_inquiry_blocks()), 'link01,phone20', '막은 횟수만 종류별로 본다');

-- 판매가 멈춘 상품의 문의
select pg_temp.login_as(:'a');
select public.ask_product_inquiry(pg_temp.s(1), '답변을 받을 문의입니다') as q1 \gset
select public.ask_product_inquiry(pg_temp.s(2), '답을 기다리는 문의입니다') as q2 \gset
select public.ask_product_inquiry(pg_temp.s(3), '메이트가 멈출 문의입니다') as q3 \gset
select pg_temp.login_as(:'b');
select public.ask_product_inquiry(pg_temp.s(1), '다른 고객의 문의입니다') as q4 \gset
select pg_temp.login_as(:'p');
select public.answer_product_inquiry(:'q1', '네, 가능합니다');
select public.provider_set_product_archived((select id from pg_temp.prod where n = 1), true);
select throws_ok(format($$ select public.answer_product_inquiry(%L, '늦은 답입니다') $$, :'q4'), '22023', null, '닫힌 문의에는 답할 수 없다');
select pg_temp.login_as(:'adm', 'aal2');
select public.admin_set_product_suspension((select id from pg_temp.prod where n = 2), true, '확인이 필요합니다');
select public.admin_set_provider_active(:'p', false, '확인이 필요해 멈춥니다');
select pg_temp.login_as(:'a');
select is((select string_agg(status || ':' || coalesce(closed_reason, '') || ':' || coalesce(answer, ''), ',' order by product_title) from public.my_inquiries()), 'answered::네, 가능합니다,closed:stopped:,closed:stopped:', '답을 받은 것은 그대로, 기다리던 것만 닫힌다');
select throws_ok($$ select public.ask_product_inquiry(pg_temp.s(1), '멈춘 상품에 묻습니다') $$, 'P0002', null, '멈춘 상품에는 새로 물을 수 없다');
select pg_temp.logout();
select is((select string_agg(kind, ',' order by kind) from public.notifications where user_id = :'a' and kind like 'inquiry.%'), 'inquiry.answered,inquiry.closed,inquiry.closed', '닫힌 것은 닫혔다고 한 번씩 알린다');
select is((select count(*)::int from public.notification_emails where kind = 'inquiry.answered'), 1, '답변 메일은 답변이 등록된 문의에만 쌓인다');
select is((select count(*)::int from public.notification_emails where kind = 'inquiry.answered' and user_id = :'p'), 0, '답변한 메이트에게는 답변 메일이 가지 않는다');
-- 고객이 취소한 문의, 기한이 지난 문의에도 답변 메일은 없다
update public.provider_profiles set status = 'approved' where user_id = :'p';
select pg_temp.login_as(:'a');
select public.ask_product_inquiry(pg_temp.s(4), '곧 취소할 문의입니다') as q5 \gset
select public.close_my_inquiry(:'q5');
select public.ask_product_inquiry(pg_temp.s(3), '답이 오지 않을 문의입니다') as q6 \gset
select pg_temp.logout();
update public.product_inquiries set asked_at = now() - interval '15 days' where id = :'q6';
select private.close_stale_inquiries();
select is((select closed_reason from public.product_inquiries where id = :'q6'), 'no_answer', '14일이 지나면 닫힌다');
select is((select count(*)::int from public.notification_emails where kind = 'inquiry.answered'), 1, '취소와 기한 만료에는 답변 메일이 생기지 않는다');
select is((select count(*)::int from public.product_inquiries where id in (:'q1', :'q2', :'q3', :'q4', :'q5', :'q6')), 6, '문의를 지우지 않는다');

select * from finish();
rollback;
