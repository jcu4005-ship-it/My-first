-- 0단계: DB가 고객·메이트·관리자에게 보내는 문구를 "메이트"로 통일 (D-045)
-- "사업자등록·사업자 확인·사업자 정보"처럼 법적·행정적 의미인 말은 그대로 둔다.
-- 함수의 동작·권한·소유자는 바꾸지 않고 글자만 바꾼다 (create or replace 는 권한을 유지한다). 데이터 변경 없음.
do $$
declare
  f record;
  v_def text;
  v_new text;
begin
  for f in
    select p.oid, p.oid::regprocedure::text as name from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
       and p.prosrc ~ '(전문가|사업자)' and p.prolang <> (select oid from pg_language where lanname = 'c')
  loop
    v_def := pg_get_functiondef(f.oid);
    v_new := replace(v_def, '전문가', '메이트');
    v_new := regexp_replace(v_new, '(^|[^가-힣])사업자(가 |에게 |의 활동|의 확정| 응답이|는 예약|와 분야)', '\1메이트\2', 'g');
    if v_new <> v_def then execute v_new; end if;
  end loop;
end;
$$;
