-- 예약 대화: 당사자만 읽고 쓰기, 끝난 예약은 쓰기 불가
-- 대상 테이블: public.reservation_messages
begin;
\ir _helpers.psql
select plan(10);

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


select pg_temp.login_as(:'c');
select set_config('t.r', public.customer_request_reservation(:'sa', :'day', '{}', '')::text, false);
select throws_ok($$ select * from public.reservation_messages $$, '42501', null, '회원은 표를 직접 읽을 수 없다');
select lives_ok(format($$ select public.send_reservation_message(%L, '안녕하세요') $$, current_setting('t.r')), '고객이 보낸다');
select throws_ok(format($$ select public.send_reservation_message(%L, '   ') $$, current_setting('t.r')), '22023', null, '빈 메시지는 보낼 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select is(public.reservation_chat(current_setting('t.r')::uuid) -> 'messages' -> 0 ->> 'body', '안녕하세요', '메이트가 읽는다');
select is((public.reservation_chat(current_setting('t.r')::uuid) -> 'messages' -> 0 ->> 'mine')::boolean, false, '상대 메시지로 표시된다');
select lives_ok(format($$ select public.send_reservation_message(%L, '반갑습니다') $$, current_setting('t.r')), '메이트가 답한다');
select pg_temp.logout();
select pg_temp.login_as(:'d');
select is(public.reservation_chat(current_setting('t.r')::uuid), null, '제3자는 읽을 수 없다');
select throws_ok(format($$ select public.send_reservation_message(%L, '끼어들기') $$, current_setting('t.r')), 'P0002', null, '제3자는 쓸 수 없다');
select pg_temp.logout();
select is((select count(*)::int from public.notifications where kind = 'chat.message' and user_id = :'a'), 1, '상대에게 알림이 간다');
select pg_temp.login_as(:'c');
select public.customer_cancel_reservation(current_setting('t.r')::uuid);
select throws_ok(format($$ select public.send_reservation_message(%L, '취소 후') $$, current_setting('t.r')), '22023', null, '끝난 예약에는 쓸 수 없다');
select pg_temp.logout();

select * from finish();
rollback;
