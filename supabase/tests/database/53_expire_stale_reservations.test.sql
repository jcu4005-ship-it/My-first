-- 무응답 예약 요청 자동 마감: 답변 기한(48시간)·행사일 경과만 마감, 확정/최근 요청은 유지, 고객 알림
-- 대상 함수: private.expire_stale_reservations (표 접근은 44번 시험에서 검증)
begin;
\ir _helpers.psql
select plan(10);

select pg_temp.create_member('ka@test.local', 'expProv') as a \gset
select pg_temp.create_member('kc@test.local', 'expCust') as c \gset
insert into public.provider_profiles (user_id, category_slug, display_name) values (:'a', 'emcee', '박사회');
insert into public.products (provider_id, category_slug) values (:'a', 'emcee');
select id::text as pa from public.products where provider_id = :'a' \gset
insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
values (:'pa', 1, '마감 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능');
select id::text as va from public.product_versions where product_id = :'pa' \gset
select (now() at time zone 'Asia/Seoul')::date as today \gset
insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, requested_at) values
 (:'pa', :'va', :'a', :'c', :'today'::date + 30, '오래된 요청', 'requested', now() - interval '49 hours'),
 (:'pa', :'va', :'a', :'c', :'today'::date + 31, '최근 요청', 'requested', now() - interval '47 hours'),
 (:'pa', :'va', :'a', :'c', :'today'::date - 1, '지난 행사일 요청', 'requested', now() - interval '1 day'),
 (:'pa', :'va', :'a', :'c', :'today'::date + 32, '확정 예약', 'accepted', now() - interval '20 days');

-- 스위치가 꺼져 있으면(운영 기본값) 예전처럼 7일 규칙만 쓴다
select is(private.expire_stale_reservations(), 1, '꺼져 있으면 행사일이 지난 요청만 마감된다');
select is((select status from public.product_reservations where product_title = '오래된 요청'), 'requested', '꺼져 있으면 48시간이 지나도 그대로 기다린다');
update public.app_settings set answer_deadline_enabled = true where id;
select is((select answer_deadline_enabled from public.app_settings where id), true, '시험에서는 직접 켠다');
select is(private.expire_stale_reservations(), 1, '무응답 48시간 경과 1건이 마감된다');
select is((select status from public.product_reservations where product_title = '오래된 요청'), 'declined', '오래된 요청은 거절 처리');
select is((select provider_note from public.product_reservations where product_title = '오래된 요청'), '답변 기한이 지나 자동으로 마감되었습니다', '사유가 남는다');
select is((select status from public.product_reservations where product_title = '최근 요청'), 'requested', '최근 요청은 유지된다');
select is((select status from public.product_reservations where product_title = '확정 예약'), 'accepted', '확정 예약은 건드리지 않는다');
select is((select count(*)::int from public.notifications where user_id = :'c' and kind = 'reservation.expired'), 2, '고객에게 알림이 간다');
select is(private.expire_stale_reservations(), 0, '다시 실행해도 더 마감할 것이 없다');

select * from finish();
rollback;
