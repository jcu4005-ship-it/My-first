-- 상품 문의(질문 하나, 답변 하나)와 상품별 하루 조회 수
-- 대상: public.product_inquiries, public.product_view_days
begin;
\ir _helpers.psql
select no_plan();
select pg_temp.create_member('iq-p@test.local', '메이트') as p \gset
select pg_temp.create_member('iq-t@test.local', '팀원') as t \gset
select pg_temp.create_member('iq-a@test.local', '고객가') as a \gset
select pg_temp.create_member('iq-b@test.local', '고객나') as b \gset
select pg_temp.create_member('iq-adm@test.local', '운영') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'p', 'emcee', '문의 메이트'), (:'t', 'emcee', '팀원 메이트');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
values (:'p', 'individual', '8123456789', 'P', 'P', '서울특별시 강남구 1', '서울', '서비스업', :'p' || '/biz.pdf', :'adm');
create table pg_temp.prod (n integer, id uuid, v uuid, slug text);
grant select on pg_temp.prod to authenticated, service_role;
do $$
declare v_p uuid; v_v uuid; v_s text; v_u uuid := (select id from public.profiles where nickname = '메이트');
begin
  for i in 1..12 loop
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
insert into public.product_team_members (product_id, member_id, status) select id, :'t', 'accepted' from pg_temp.prod where n = 1;

-- 문의하기
select pg_temp.login_anon();
select throws_ok($$ select public.ask_product_inquiry('x', '질문입니다 다섯자') $$, '42501', null, '로그인하지 않으면 문의할 수 없다');
select pg_temp.login_as(:'a');
select throws_ok('select * from public.product_inquiries', '42501', null, '문의 표를 직접 볼 수 없다');
select throws_ok($$ select public.ask_product_inquiry(pg_temp.s(1), '짧음') $$, '22023', null, '너무 짧은 질문은 받지 않는다');
select throws_like($$ select public.ask_product_inquiry(pg_temp.s(1), '010-1234-5678로 전화 주세요') $$, '연락처나 링크%', '전화번호는 적을 수 없다');
select throws_like($$ select public.ask_product_inquiry(pg_temp.s(1), 'https://spam.test 보세요') $$, '연락처나 링크%', '링크는 적을 수 없다');
select throws_ok($$ select public.ask_product_inquiry('none', '질문입니다 다섯자') $$, 'P0002', null, '없는 상품에는 문의할 수 없다');
select public.ask_product_inquiry(pg_temp.s(1), '야외 예식도 진행하시나요?') as q \gset
select throws_ok($$ select public.ask_product_inquiry(pg_temp.s(1), '답이 오기 전에 또 묻습니다') $$, '22023', '이 상품에는 답변을 기다리는 문의가 이미 있어요', '답변 전에는 같은 상품에 하나만');
select pg_temp.login_as(:'p');
select throws_ok($$ select public.ask_product_inquiry(pg_temp.s(1), '내 상품에 묻습니다 다섯자') $$, '22023', null, '내 상품에는 문의할 수 없다');
select pg_temp.login_as(:'t');
select throws_ok($$ select public.ask_product_inquiry(pg_temp.s(1), '팀원이 묻습니다 다섯자') $$, '22023', null, '팀원도 자기 팀 상품에는 문의할 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where user_id = :'p' and kind = 'inquiry.asked' and body not like '%야외%'), 1, '메이트에게 질문 내용 없이 알린다');
select is((select count(*)::int from public.reservation_messages) + (select count(*)::int from public.event_plan_invites), 0, '예약 대화와 참여 가능 문의에는 아무것도 생기지 않는다');

-- 답변하기
select pg_temp.login_as(:'b');
select throws_ok(format($$ select public.answer_product_inquiry(%L, '제가 답합니다') $$, :'q'), 'P0002', null, '다른 회원은 답할 수 없다');
select is((select count(*)::int from public.my_inquiries()) + (select count(*)::int from public.provider_inquiries()), 0, '남의 문의는 보이지 않는다');
select pg_temp.login_as(:'p');
select is((select customer_nickname || ':' || status from public.provider_inquiries()), '고객가:waiting', '메이트는 닉네임과 질문을 본다');
select throws_like(format($$ select public.answer_product_inquiry(%L, '메일 a@b.com 주세요') $$, :'q'), '연락처나 링크%', '답변에도 연락처를 적을 수 없다');
select public.answer_product_inquiry(:'q', '네, 합니다');
select throws_ok(format($$ select public.answer_product_inquiry(%L, '두 번째 답') $$, :'q'), '22023', null, '답변은 한 번만');
select pg_temp.login_as(:'a');
select is((select answer || ':' || status from public.my_inquiries()), '네, 합니다:answered', '고객이 답변을 본다');
select lives_ok($$ select public.ask_product_inquiry(pg_temp.s(1), '답을 받은 뒤 다시 묻습니다') $$, '답변을 받은 뒤에는 다시 물을 수 있다');

select pg_temp.logout();
update public.product_inquiries set asked_at = asked_at - interval '1 hour' where id = :'q'; -- 한 처리 안에서는 시각이 같으므로 순서를 만든다
-- 예약으로 이어지기
select pg_temp.login_as(:'a');
select lives_ok($$ select public.customer_request_reservation(pg_temp.s(1), current_date + 20) $$, '문의한 상품을 예약한다');
select is((select count(*)::int from public.my_inquiries() where has_reservation), 1, '가장 최근 문의에 예약이 이어진다');
select is((select count(*)::int from public.my_inquiries() where has_reservation and status = 'waiting'), 1, '답변 대기 상태는 그대로 둔다');

-- 하루 10개
select lives_ok($$ select public.ask_product_inquiry(pg_temp.s(g), '같은 날 여러 개를 묻습니다') from generate_series(2, 9) g $$, '하루 10개까지 보낸다');
select throws_like($$ select public.ask_product_inquiry(pg_temp.s(10), '열한 번째로 묻습니다') $$, '%하루 10개까지%', '열한 번째는 막는다');

-- 취소, 신고
select id as q2 from public.my_inquiries() where product_title = '상품 2' \gset
select public.close_my_inquiry(:'q2');
select throws_ok(format('select public.close_my_inquiry(%L)', :'q'), '22023', null, '답변이 온 문의는 취소할 수 없다');
select pg_temp.login_as(:'p');
select throws_ok(format($$ select public.answer_product_inquiry(%L, '늦은 답') $$, :'q2'), '22023', null, '취소한 문의에는 답할 수 없다');
select id as q3 from public.provider_inquiries() where product_title = '상품 3' \gset
select public.report_product_inquiry(:'q3', '광고 글입니다');
select throws_ok(format($$ select public.report_product_inquiry(%L, '또 신고합니다') $$, :'q3'), '22023', null, '한 문의는 한 번만 신고한다');
select throws_ok('select * from public.admin_reported_inquiries()', '42501', null, '메이트는 신고 목록을 볼 수 없다');
select pg_temp.login_as(:'adm', 'aal2');
select is((select string_agg(product_title, ',') from public.admin_reported_inquiries()), '상품 3', '관리자는 신고된 문의만 본다');
select public.admin_handle_inquiry_report(:'q3', '광고 확인함');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where action = 'inquiry.report_handle' and actor_id = :'adm'), 1, '신고를 확인한 기록이 남는다');

-- 14일, 정지
update public.product_inquiries set asked_at = now() - interval '15 days' where product_title = '상품 4';
select is(private.close_stale_inquiries(), 1, '14일이 지난 문의를 닫는다');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'inquiry.closed'), 1, '닫힌 것을 고객에게 알린다');
update public.profiles set status = 'suspended' where id = :'a';
select is((select count(*)::int from public.product_inquiries where status = 'waiting'), 0, '이용이 정지된 회원의 답변 전 문의는 닫힌다');

-- 조회 수
select is((select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'product_view_days'), 'product_id,day,views', '상품, 날짜, 숫자만 저장한다');
select pg_temp.login_as(:'b');
select throws_ok($$ select public.record_product_view(pg_temp.s(1)) $$, '42501', null, '회원이 직접 숫자를 올릴 수 없다');
select throws_ok('select * from public.product_view_days', '42501', null, '표를 직접 볼 수 없다');
select pg_temp.login_service();
select is(public.record_product_view(pg_temp.s(1)), true, '손님이 본 것을 센다');
select is(public.record_product_view(pg_temp.s(1), :'b'), true, '회원이 본 것을 센다');
select is(public.record_product_view(pg_temp.s(1), :'p'), false, '메이트 본인은 세지 않는다');
select is(public.record_product_view(pg_temp.s(1), :'t'), false, '팀원은 세지 않는다');
select is(public.record_product_view(pg_temp.s(1), :'adm'), false, '관리자는 세지 않는다');
select is(public.record_product_view('none'), false, '없는 상품은 세지 않는다');
select pg_temp.logout();
insert into public.product_view_days select id, (now() at time zone 'Asia/Seoul')::date - 40, 5 from pg_temp.prod where n = 1;
select pg_temp.login_as(:'p');
select is((select sum(views)::int from public.my_product_views()), 2, '메이트는 내 상품의 30일 숫자를 본다');
select pg_temp.login_as(:'b');
select is((select count(*)::int from public.my_product_views()), 0, '남의 숫자는 볼 수 없다');
select throws_ok('select * from public.admin_product_views()', '42501', null, '회원은 전체 숫자를 볼 수 없다');
select pg_temp.login_as(:'adm', 'aal2');
select is((select last_30 || ':' || total from public.admin_product_views()), '2:7', '관리자는 상품별 합계를 본다');
select pg_temp.logout();

select * from finish();
rollback;
