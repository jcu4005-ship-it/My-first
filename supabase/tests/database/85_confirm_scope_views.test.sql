-- 확정할 때 거절하는 범위(팀 포함), 조회 수 월 합계, 메일 주소 변경
-- 대상: public.product_reservations, public.product_view_days, public.product_view_months
begin;
\ir _helpers.psql
select no_plan();
select pg_temp.create_member('cs-x@test.local', '메이트엑스') as x \gset
select pg_temp.create_member('cs-y@test.local', '메이트와이') as y \gset
select pg_temp.create_member('cs-z@test.local', '메이트제트') as z \gset
select pg_temp.create_member('cs-a@test.local', '고객에이') as a \gset
select pg_temp.create_member('cs-adm@test.local', '운영') as adm \gset
select pg_temp.grant_role_direct(:'adm', 'admin');
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'x', 'emcee', '엑스'), (:'y', 'emcee', '와이'), (:'z', 'emcee', '제트');
insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
select u.id, 'individual', u.no, 'P', 'P', '서울특별시 강남구 1', '서울', '서비스업', u.id || '/biz.pdf', :'adm' from (values (:'x'::uuid, '8123456701'), (:'y'::uuid, '8123456702'), (:'z'::uuid, '8123456703')) u (id, no);
create table pg_temp.prod (name text primary key, id uuid, v uuid);
create function pg_temp.mk(p_name text, p_user uuid) returns void language plpgsql as $$
declare v_p uuid; v_v uuid;
begin
  insert into public.products (provider_id, category_slug) values (p_user, 'emcee') returning id into v_p;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
  values (v_p, 1, p_name, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 1000, '7일 전까지') returning id into v_v;
  update public.product_versions set status = 'submitted', submitted_at = now() where id = v_v;
  update public.product_versions set status = 'approved', reviewed_at = now() where id = v_v;
  update public.products set published_version_id = v_v where id = v_p;
  insert into public.product_availability (product_id, day, state) values (v_p, current_date + 20, 'open');
  insert into pg_temp.prod values (p_name, v_p, v_v);
end $$;
select pg_temp.mk('엑스 단독', :'x'), pg_temp.mk('와이 단독', :'y'), pg_temp.mk('제트 단독', :'z'), pg_temp.mk('와이와 엑스 팀', :'y');
insert into public.product_team_members (product_id, member_id, status) select id, :'x', 'accepted' from pg_temp.prod where name = '와이와 엑스 팀';
-- 고객마다 한 상품에 하나씩
create table pg_temp.res (k text primary key, id uuid, customer uuid);
create function pg_temp.book(p_k text, p_name text, p_status text default 'requested') returns void language plpgsql as $$
declare v_c uuid := pg_temp.create_member(p_k || '@test.local', replace(p_k, '-', '')); v_id uuid;
begin
  insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, payment_due_at)
  select p.id, p.published_version_id, p.provider_id, v_c, current_date + 20, t.name, p_status, case when p_status = 'awaiting_payment' then now() + interval '5 hours' end
    from pg_temp.prod t join public.products p on p.id = t.id where t.name = p_name returning id into v_id;
  insert into pg_temp.res values (p_k, v_id, v_c);
end $$;
create function pg_temp.st(p_k text) returns text language sql as $$ select r.status::text from public.product_reservations r join pg_temp.res t on t.id = r.id where t.k = p_k $$;

select pg_temp.book('tm-wait', '와이와 엑스 팀'), pg_temp.book('yy-wait', '와이 단독'), pg_temp.book('zz-wait', '제트 단독'), pg_temp.book('xx-wait', '엑스 단독');
select pg_temp.book('zz-hold', '제트 단독', 'awaiting_payment'); -- 제트는 결제 대기로 찬 상태
select pg_temp.book('xx-go', '엑스 단독');
select private.confirm_reservation((select id from pg_temp.res where k = 'xx-go'), '');
select is(pg_temp.st('xx-go'), 'accepted', '엑스의 예약이 확정된다');
select is(pg_temp.st('xx-wait'), 'declined', '엑스의 다른 대기 요청은 거절된다');
select is(pg_temp.st('tm-wait'), 'declined', '엑스가 함께하는 팀 상품의 대기 요청도 거절된다');
select is(pg_temp.st('yy-wait'), 'requested', '팀 동료의 단독 상품 요청은 그대로다');
select is(pg_temp.st('zz-wait') || ':' || pg_temp.st('zz-hold'), 'requested:awaiting_payment', '상관없는 메이트는 차 있어도 그대로다');
select is((select body from public.notifications where user_id = (select customer from pg_temp.res where k = 'tm-wait') and kind = 'reservation.declined'), '"와이와 엑스 팀" — 같은 날 다른 예약이 확정되었어요.', '내가 요청한 상품 이름으로 알린다');

-- 조회 수: 오늘을 2028-03-15로 보고 정리한다. 2027-02-01부터는 날짜별로 남는다
select id as p1 from pg_temp.prod where name = '엑스 단독' \gset
select id as p2 from pg_temp.prod where name = '와이 단독' \gset
insert into public.product_view_days values (:'p1', '2026-12-31', 1), (:'p1', '2027-01-01', 2), (:'p1', '2027-01-31', 3), (:'p1', '2027-02-01', 4), (:'p1', '2028-03-15', 5), (:'p2', '2027-01-10', 7);
select is(private.roll_up_product_views('2028-03-15'), 4, '13개월이 지난 네 줄을 옮긴다');
select is((select string_agg(month || '=' || views, ',' order by month) from public.product_view_months where product_id = :'p1'), '2026-12-01=1,2027-01-01=5', '달마다 하나로 더한다');
select is((select views from public.product_view_months where product_id = :'p2'), 7::bigint, '상품끼리 섞이지 않는다');
select is((select string_agg(day || '=' || views, ',' order by day) from public.product_view_days where product_id = :'p1'), '2027-02-01=4,2028-03-15=5', '최근 13개월은 날짜별로 남는다');
select is(private.roll_up_product_views('2028-03-15'), 0, '다시 실행해도 옮길 것이 없다');
insert into public.product_view_days values (:'p1', '2027-01-20', 10);
select private.roll_up_product_views('2028-03-15');
select is((select sum(views) from public.product_view_months where product_id = :'p1') + (select sum(views) from public.product_view_days where product_id = :'p1'), 25::numeric, '합계는 처음부터 더한 것과 같다 (두 번 세지 않는다)');
select is((select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'product_view_months'), 'product_id,month,views', '상품, 달, 숫자만 저장한다');
select pg_temp.login_as(:'x');
select throws_ok('select * from public.product_view_months', '42501', null, '회원은 표를 직접 볼 수 없다');
select throws_ok('select private.roll_up_product_views()', '42501', null, '회원은 정리 작업을 부를 수 없다');
select pg_temp.login_as(:'adm', 'aal2');
select is((select total from public.admin_product_views() where product_id = :'p1'), 25::bigint, '관리자 누적 합계는 줄지 않는다');
select pg_temp.logout();

-- 메일: 대기 중에 주소를 바꾸면 새 주소로만 간다
update public.app_settings set email_notifications_enabled = true where id;
select private.notify(:'a', 'support_reply', '제목', '', '/me');
update auth.users set email = 'cs-a-new@test.local' where id = :'a';
select is((select address from public.claim_notification_emails(50, 90) where kind = 'support_reply'), 'cs-a-new@test.local', '보내기 직전의 주소를 읽는다. 이전 주소로 가지 않는다');

select * from finish();
rollback;
