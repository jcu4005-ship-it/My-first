-- 후기 답글 알림: 답글이 처음 달릴 때 작성 고객에게만 1건
-- 대상 테이블: public.product_reviews (기본 규칙은 47번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(3);

select pg_temp.create_member('ra3@test.local', 'rrProv') as a \gset
select pg_temp.create_member('rc3@test.local', 'rrCust') as c \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '답글 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
values (:'pa', :'va', :'a', :'c', :'today'::date - 3, '답글 상품', 'accepted', now());
select id::text as r1 from public.product_reservations \gset
select pg_temp.login_as(:'c');
select public.customer_write_product_review(:'r1'::uuid, 5, '차분하고 매끄럽게 진행해 주셨어요.');
select pg_temp.logout();
select id::text as rv from public.product_reviews limit 1 \gset
select pg_temp.login_as(:'a');
select public.provider_reply_product_review(:'rv'::uuid, '감사합니다, 또 뵙겠습니다');
select pg_temp.logout();

select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'review.replied'), 1, '답글이 달리면 고객에게 알림이 간다');
select is((select count(*)::int from public.notifications where user_id = :'a' and kind = 'review.replied'), 0, '메이트에게는 가지 않는다');
select is((select link from public.notifications where kind = 'review.replied'), '/me/reservations', '알림은 내 예약 화면으로 연결된다');

select * from finish();
rollback;
