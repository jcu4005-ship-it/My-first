-- 상품 가용일 (사업자가 예약을 받을 수 있는 날짜를 표시)
-- 신규 테이블 1개 + 신규 함수만 추가한다. 기존 테이블·함수는 변경하지 않는다.
--
-- 정책 메모: 예약 단위(하루 몇 건·시간대)는 아직 확정되지 않았다. 그래서 "날짜 단위 열림/닫힘"만 기록하고
-- 정원·시간대 컬럼은 두지 않는다 (확정되면 컬럼 추가만으로 확장 가능).
--   open   = 이 날짜에 예약 요청을 받을 수 있음
--   closed = 이 날짜는 받지 않음 (사업자가 명시적으로 막음)
--   (행 없음) = 아직 표시하지 않음 → 고객에게는 열린 날짜로 보이지 않음

create table public.product_availability (
  product_id uuid not null references public.products (id) on delete restrict,
  day date not null,
  state text not null check (state in ('open', 'closed')),
  updated_at timestamptz not null default now(),
  primary key (product_id, day)
);
create trigger product_availability_set_updated_at before update on public.product_availability
  for each row execute function private.set_updated_at();
alter table public.product_availability enable row level security;
revoke all on public.product_availability from public, anon, authenticated;

-- 1. 사업자: 날짜 여러 개를 한 번에 열기/닫기/표시 지우기 ---------------------------------
create function public.provider_set_product_days(p_product_id uuid, p_days date[], p_state text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  p public.products;
  v_days date[];
  v_count integer;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_state is null or p_state not in ('open', 'closed', 'clear') then
    raise exception '상태는 open, closed, clear 중 하나여야 해요' using errcode = '22023';
  end if;
  select * into p from public.products where id = p_product_id and provider_id = v_user for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if p.status = 'suspended' then
    raise exception '운영팀이 판매를 중지한 상품이에요. 운영팀에 문의해 주세요' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct d), '{}') into v_days from unnest(coalesce(p_days, '{}')) d where d is not null;
  if cardinality(v_days) = 0 then raise exception '날짜를 하나 이상 골라 주세요' using errcode = '22023'; end if;
  if cardinality(v_days) > 62 then raise exception '한 번에 최대 62일까지 바꿀 수 있어요' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_days) d where d < v_today or d > v_today + 365) then
    raise exception '오늘부터 1년 안의 날짜만 정할 수 있어요' using errcode = '22023';
  end if;

  if p_state = 'clear' then
    delete from public.product_availability where product_id = p.id and day = any (v_days);
    get diagnostics v_count = row_count;
  else
    insert into public.product_availability (product_id, day, state)
    select p.id, d, p_state from unnest(v_days) d
    on conflict (product_id, day) do update set state = excluded.state;
    v_count := cardinality(v_days);
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product.availability', 'product', p.id, jsonb_build_object('state', p_state, 'days', v_count));
  return v_count;
end;
$$;

-- 2. 사업자: 내 상품의 날짜 보기 ------------------------------------------------------------
create function public.my_product_days(p_product_id uuid, p_from date default null, p_to date default null)
returns table (day date, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.day, a.state
    from public.product_availability a
    join public.products p on p.id = a.product_id
   where p.id = p_product_id and p.provider_id = auth.uid()
     and a.day >= coalesce(p_from, (now() at time zone 'Asia/Seoul')::date)
     and a.day <= coalesce(p_to, (now() at time zone 'Asia/Seoul')::date + 365)
   order by a.day
   limit 400
$$;

-- 3. 고객: 공개 상품의 열린 날짜 (오늘 이후만) ---------------------------------------------------
create function public.public_product_open_days(p_slug text, p_from date default null, p_to date default null)
returns table (day date)
language sql
stable
security definer
set search_path = ''
as $$
  select a.day
    from public.products p
    join public.product_availability a on a.product_id = p.id and a.state = 'open'
   where p.slug = p_slug and private.product_is_public(p.id)
     and a.day >= greatest(coalesce(p_from, (now() at time zone 'Asia/Seoul')::date), (now() at time zone 'Asia/Seoul')::date)
     and a.day <= least(coalesce(p_to, (now() at time zone 'Asia/Seoul')::date + 365), (now() at time zone 'Asia/Seoul')::date + 365)
   order by a.day
   limit 400
$$;

revoke all on function public.provider_set_product_days(uuid, date[], text) from public, anon;
grant execute on function public.provider_set_product_days(uuid, date[], text) to authenticated;
revoke all on function public.my_product_days(uuid, date, date) from public, anon;
grant execute on function public.my_product_days(uuid, date, date) to authenticated;
revoke all on function public.public_product_open_days(text, date, date) from public;
grant execute on function public.public_product_open_days(text, date, date) to anon, authenticated;
