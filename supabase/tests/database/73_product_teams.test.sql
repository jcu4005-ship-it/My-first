-- 팀 상품: 초대·수락·거절·나가기, 수락한 구성원만 공개, 담당 분야 합치기
-- 대상 테이블: public.product_team_members
begin;
\ir _helpers.psql
select plan(17);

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


select id::text as pid from public.products where slug = :'sa' \gset
select pg_temp.login_as(:'c');
select throws_ok($$ select * from public.product_team_members $$, '42501', null, '회원은 표를 직접 읽을 수 없다');
select throws_ok(format($$ select public.provider_invite_team_member(%L, 'x-b') $$, :'pid'), 'P0002', null, '남의 상품에 초대할 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'a');
select throws_ok(format($$ select public.provider_invite_team_member(%L, 'x-a') $$, :'pid'), '22023', null, '본인은 초대할 수 없다');
select throws_ok(format($$ select public.provider_invite_team_member(%L, 'nobody') $$, :'pid'), 'P0002', null, '없는 전문가는 초대할 수 없다');
select lives_ok(format($$ select public.provider_invite_team_member(%L, 'x-b', '축가 1곡') $$, :'pid'), '전문가를 초대한다');
select throws_ok(format($$ select public.provider_invite_team_member(%L, 'x-b') $$, :'pid'), '22023', null, '두 번 초대할 수 없다');
select set_config('t.t', (select id from public.my_product_team(:'pid'))::text, false);
select throws_ok(format($$ select public.provider_respond_team_invite(%L, true) $$, current_setting('t.t')), 'P0002', null, '대표가 대신 수락할 수 없다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select count(*)::int from public.public_product_team(:'sa')), 0, '수락 전에는 고객에게 보이지 않는다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select is((select lead_name from public.my_team_invites()), '박사회', '초대받은 전문가가 초대를 본다');
select lives_ok(format($$ select public.provider_respond_team_invite(%L, true) $$, current_setting('t.t')), '직접 수락한다');
select pg_temp.logout();
select pg_temp.login_anon();
select is((select name from public.public_product_team(:'sa')), '이축가', '수락한 구성원이 공개된다');
select is(public.public_plan_candidates('wedding', :'day', '서울', '{emcee}'), '[]'::jsonb, '필요 없는 분야까지 묶인 팀 상품은 추천하지 않는다');
select is(jsonb_array_length(public.public_plan_candidates('wedding', :'day', '서울', '{emcee,singer}') -> 0 -> 'covers') + jsonb_array_length(public.public_plan_candidates('wedding', :'day', '서울', '{emcee,singer}') -> 1 -> 'covers'), 3, '팀 상품은 두 분야를 함께 맡는다');
select pg_temp.logout();
select pg_temp.login_as(:'c');
select throws_ok(format($$ select public.customer_save_event_plan('wedding', %L, '서울', '{emcee,singer}', jsonb_build_array(jsonb_build_object('slug', %L), jsonb_build_object('slug', %L))) $$, :'day', :'sa', :'sb'), '22023', null, '팀 상품과 같은 분야 상품을 겹쳐 담을 수 없다');
select throws_ok(format($$ select public.provider_remove_team_member(%L) $$, current_setting('t.t')), 'P0002', null, '제3자는 구성원을 뺄 수 없다');
select pg_temp.logout();
select pg_temp.login_as(:'b');
select lives_ok(format($$ select public.provider_remove_team_member(%L) $$, current_setting('t.t')), '구성원이 스스로 나간다');
select pg_temp.logout();
select is(private.product_covers(:'pid'::uuid), '{emcee}'::text[], '나가면 담당 분야에서도 빠진다');

select * from finish();
rollback;
