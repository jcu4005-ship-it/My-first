-- 메이트의 참가자 차단: 내 프로그램 신청 건으로만, 차단되면 새 신청 불가, 표는 직접 못 봄
begin;
\ir _helpers.psql
select plan(11);

select pg_temp.create_member('hb_h@test.local', 'blkHost') as h \gset
select pg_temp.create_member('hb_h2@test.local', 'blkHost2') as h2 \gset
select pg_temp.create_member('hb_p@test.local', 'blkPart') as p \gset
select pg_temp.create_member('hb_q@test.local', 'blkOther') as q \gset
select pg_temp.published_session(:'h', 0, 6) as s \gset
select pg_temp.published_session(:'h', 0, 6) as s2 \gset
select pg_temp.published_session(:'h2', 0, 6) as s3 \gset

select pg_temp.login_as(:'p');
select lives_ok(format($$ select public.book_session(%L, 1) $$, :'s'), '참가자가 신청');
select pg_temp.logout();
select id as b from public.bookings where session_id = :'s' and user_id = :'p' \gset

select pg_temp.login_as(:'h');
select lives_ok(format($$ select public.host_block_booker(%L) $$, :'b'), '메이트가 신청 건으로 차단');
select is((select count(*)::int from public.host_blocked_list()), 1, '차단 목록에 1명');
select is((select nickname from public.host_blocked_list()), 'blkPart', '목록에는 닉네임만 보임');
select throws_ok($$ select * from public.host_blocks $$, '42501', null, '표는 직접 읽을 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'q');
select throws_ok(format($$ select public.host_block_booker(%L) $$, :'b'), '42501', null, '메이트가 아니면 차단 불가');
select lives_ok(format($$ select public.book_session(%L, 1) $$, :'s2'), '차단되지 않은 다른 참가자는 신청 가능');
select pg_temp.logout();

select pg_temp.login_as(:'p');
select throws_ok(format($$ select public.book_session(%L, 1) $$, :'s2'), '22023', null, '차단된 사람은 그 메이트의 다른 일정에 신청 불가');
select lives_ok(format($$ select public.book_session(%L, 1) $$, :'s3'), '다른 메이트의 프로그램에는 신청 가능');
select pg_temp.logout();
select id as b3 from public.bookings where session_id = :'s3' and user_id = :'p' \gset

select pg_temp.login_as(:'h');
select throws_ok(format($$ select public.host_block_booker(%L) $$, :'b3'), 'P0002', null, '남의 프로그램 신청은 차단할 수 없다');
select public.host_unblock((select block_id from public.host_blocked_list() limit 1));
select pg_temp.logout();

select pg_temp.login_as(:'p');
select lives_ok(format($$ select public.book_session(%L, 1) $$, :'s2'), '차단 해제 후 다시 신청 가능');
select pg_temp.logout();

select * from finish();
rollback;
