-- 짧은 입점 지원서 (D-081): 7칸만으로 제출, 본인 파일만, 개수 제한, 예전 내용 보존, 운영팀이 옮겨 적은 뒤 승인, 작업 사진 공개, 탈퇴 정리
begin;
\ir _helpers.psql
select plan(38);

select pg_temp.create_member('sa@test.local', 'shortA') as a \gset
select pg_temp.create_member('sb@test.local', 'shortB') as b \gset
select pg_temp.create_member('sd@test.local', 'shortAdmin') as d \gset
select pg_temp.grant_role_direct(:'d', 'admin');
select 'https://x.supabase.co/storage/v1/object/public/product-photos/' || :'a' || '/work-' as photo, 'https://x.supabase.co/storage/v1/object/public/mate-videos/' || :'a' || '/work-' as video \gset

create function pg_temp.save(works text[], num text default '100-00-00009', doc text default null, consent boolean default true, name text default '박사회') returns uuid language sql as $$
  select public.save_mate_application('emcee', name, '결혼식 사회를 8년째 보고 있는 사회자입니다.', array['서울'], works, num, doc, consent)
$$;

select pg_temp.login_anon();
select throws_ok($$ select pg_temp.save('{}') $$, '42501', null, '비로그인은 지원서를 저장할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'a');
select lives_ok($$ select public.save_mate_application('', '', '', '{}', '{}', '', '', false) $$, '빈 칸으로도 임시 저장된다');
select is((select event_slugs from public.provider_applications where applicant_id = :'a'), array['wedding'], '행사는 묻지 않고 웨딩으로 시작한다');
select throws_ok(format($$ select pg_temp.save(array[%L]) $$, 'https://x.supabase.co/storage/v1/object/public/product-photos/' || :'b' || '/work-1.jpg'), '22023', null, '남의 사진은 넣을 수 없다');
select throws_ok($$ select pg_temp.save(array['https://example.com/a.jpg']) $$, '22023', null, '바깥 주소는 넣을 수 없다');
select throws_ok(format($$ select pg_temp.save(array[%L]) $$, 'https://x.supabase.co/storage/v1/object/public/business-docs/' || :'a' || '/work-1.jpg'), '22023', null, '비공개 서류 저장소의 파일은 넣을 수 없다');
select throws_ok(format($$ select pg_temp.save(array[%L]) $$, :'photo' || '1.svg'), '22023', null, '허용하지 않는 파일 형식은 넣을 수 없다');
select throws_ok(format($$ select pg_temp.save(array(select %L || n || '.mp4' from generate_series(1, 4) n)) $$, :'video'), '22023', null, '영상은 3개까지');
select lives_ok(format($$ select pg_temp.save(array(select %L || n || '.jpg' from generate_series(1, 10) n) || array(select %L || n || '.mov' from generate_series(1, 3) n)) $$, :'photo', :'video'), '사진 10장과 영상 3개는 저장된다');
select throws_ok($$ select pg_temp.save('{}', '0000000000') $$, '22023', null, '모두 0인 번호는 저장되지 않는다');
select throws_ok(format($$ select pg_temp.save(array(select %L || n || '.jpg' from generate_series(1, 11) n)) $$, :'photo'), '22023', null, '사진은 10장까지');
select throws_ok($$ select pg_temp.save('{}', '1000000010') $$, '22023', null, '틀린 사업자번호는 저장되지 않는다');
select throws_ok(format($$ select pg_temp.save('{}', '1000000009', %L) $$, :'b' || '/biz.pdf'), '22023', null, '남의 사업자등록증은 넣을 수 없다');

select pg_temp.save('{}', '1000000009', :'a' || '/biz.pdf');
select throws_ok($$ select public.submit_provider_application() $$, '22023', '작업 사진이나 영상을 하나 이상 올려 주세요', '작업 사진이나 영상이 없으면 제출할 수 없다');
select pg_temp.save(array[:'photo' || '1.jpg', :'video' || '2.mp4'], '', null);
select throws_ok($$ select public.submit_provider_application() $$, '22023', null, '사업자번호가 없으면 제출할 수 없다');
select pg_temp.save(array[:'photo' || '1.jpg', :'video' || '2.mp4'], '1000000009', :'a' || '/biz.pdf', false);
select throws_ok($$ select public.submit_provider_application() $$, '22023', null, '동의하지 않으면 제출할 수 없다');
select pg_temp.save(array[:'photo' || '1.jpg', :'video' || '2.mp4'], '1000000009', :'a' || '/biz.pdf');
select pg_temp.logout();
update public.provider_applications set career = '예전에 적은 경력', instagram_handle = 'old' where applicant_id = :'a';
select pg_temp.login_as(:'a');
select pg_temp.save(array[:'photo' || '1.jpg', :'video' || '2.mp4'], '1000000009', :'a' || '/biz.pdf');
select is((select career || instagram_handle from public.provider_applications where applicant_id = :'a'), '예전에 적은 경력old', '더 받지 않는 칸에 적어 둔 내용은 지우지 않는다');
select lives_ok($$ select public.submit_provider_application() $$, '한 줄 소개, 상호, 주소 없이도 제출된다');
select throws_ok($$ select pg_temp.save('{}') $$, '22023', null, '심사 중에는 고칠 수 없다');
select throws_ok(format($$ select public.admin_check_business(%L, 'individual', '상호', '대표', '서울 강남구 1', true, true, true, true, '') $$, (select id from public.provider_applications where applicant_id = :'a')), '42501', null, '지원자는 사업자 내용을 적을 수 없다');
select pg_temp.logout();
select is((select business_type || '/' || legal_name from public.provider_application_business b join public.provider_applications a on a.id = b.application_id where a.applicant_id = :'a'), 'individual/', '사업자 유형은 번호로 고르고, 상호를 보내지 않아도 저장된다 (예전 화면)');
select is(private.business_type_of('1248100998') || '/' || coalesce(private.business_type_of(''), '없음'), 'corporate/없음', '법인 번호와 빈 번호');

select set_config('t.app', (select id::text from public.provider_applications where applicant_id = :'a'), false);
select pg_temp.login_as(:'b');
select throws_ok(format($$ select public.save_mate_application('emcee', '다른사람', '', '{}', '{}', '1000000009', %L, true); select public.submit_provider_application() $$, :'b' || '/biz.pdf'), '22023', null, '소개와 작업이 없으면 제출할 수 없다');
select public.save_mate_application('emcee', '다른사람', '결혼식 사회를 오래 본 사회자입니다. 반갑습니다.', array['서울'], array[replace(:'photo', :'a', :'b') || '1.jpg'], '1000000009', :'b' || '/biz.pdf', true);
select throws_ok($$ select public.submit_provider_application() $$, '22023', '이미 등록되었거나 심사 중인 사업자입니다. 운영팀에 문의해 주세요', '심사 중인 사업자번호로는 제출할 수 없다');
select pg_temp.logout();

select pg_temp.login_as(:'b');
select public.save_mate_application('emcee', '다른사람', '결혼식 사회를 오래 본 사회자입니다. 반갑습니다.', array['서울'], '{}', '1248100998', null, true, '다른 회사', '이대표', '경상남도 창원시 1');
select public.save_mate_application('emcee', '다른사람', '결혼식 사회를 오래 본 사회자입니다. 반갑습니다.', array['서울'], '{}', '1248100998', null, true);
select pg_temp.logout();
select is((select concat_ws('/', business_type, legal_name, representative_name, business_address, business_region) from public.provider_application_business b join public.provider_applications a on a.id = b.application_id where a.applicant_id = :'b'), 'corporate/다른 회사/이대표/경상남도 창원시 1/경남', '메이트가 적은 상호, 대표자, 주소가 남고 시·도를 안다');

select pg_temp.login_as(:'d', 'aal2');
select throws_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', '') $$, '22023', null, '운영팀이 내용을 적고 확인하기 전에는 승인할 수 없다');
select throws_ok($$ select public.admin_check_business(current_setting('t.app')::uuid, 'individual', '박사회', '박사회', '강남구 1번지', true, true, true, true, '') $$, '22023', null, '시·도가 없는 주소는 받지 않는다');
select throws_ok($$ select public.admin_check_business(current_setting('t.app')::uuid, 'individual', '', '박사회', '서울 강남구 1', true, true, true, true, '') $$, '22023', null, '상호가 비면 저장되지 않는다');
select lives_ok($$ select public.admin_check_business(current_setting('t.app')::uuid, 'individual', '박사회 스튜디오', '박사회', '충청북도 청주시 상당구 1', true, true, true, true, '확인') $$, '사업자등록증을 보고 적고 4항목을 확인한다');
select lives_ok($$ select public.admin_review_provider_application(current_setting('t.app')::uuid, 'approve', '') $$, '승인');
select pg_temp.logout();
select is((select business_region || '/' || legal_name || '/' || business_item from public.provider_business where user_id = :'a'), '충북/박사회 스튜디오/', '주소에서 시·도를 알아낸다. 업태·종목은 비어 있어도 된다');
select is((select count(*)::int from public.audit_logs where action = 'provider_application.business_details' and target_id::text = current_setting('t.app')), 1, '적은 기록이 남는다');
select ok(not exists (select 1 from public.audit_logs where action = 'provider_application.business_details' and after::text ~ '박사회|충청북도'), '기록에 상호나 주소는 남지 않는다');
select is((select array_agg(kind order by sort_order) from public.provider_portfolio_items where provider_id = :'a'), array['photo', 'video'], '올린 사진과 영상이 작업 사진이 된다');
select is(private.region_of_address('전북특별자치도 전주시 1'), '전북', '바뀐 행정구역 이름도 안다');
select is(private.region_of_address('광주광역시 북구 1') || private.region_of_address('경기도 광주시 1'), '광주경기', '광주광역시와 경기도 광주시를 헷갈리지 않는다');
select ok((select public and file_size_limit = 52428800 from storage.buckets where id = 'mate-videos'), '영상 저장소는 50MB까지');
update public.profiles set status = 'withdrawn' where id = :'a';
select is((select cardinality(work_urls) from public.provider_applications where applicant_id = :'a'), 0, '탈퇴하면 지원서의 사진 주소도 지운다');

select * from finish();
rollback;
