-- 부모 주문 + 사업자별 하위 주문(예약 요청) 구조, 복수 사업자 패키지
-- 신규 테이블 2개 + 신규 함수만 추가한다. 기존 객체와 S7의 product_reservations 테이블은 변경하지 않는다.
--
-- 구조: 부모 주문(product_orders, 고객·행사일·요청 내용) 1개에 하위 예약 요청(product_reservations)이 1~5개 연결된다.
--       사업자마다 자기 하위 요청만 보고 수락·거절한다 (기존 S7 함수 그대로).
-- 정책 미확정(docs/OPEN_POLICIES.md #2): 패키지의 일부 사업자가 거절했을 때의 처리(전체 취소/고객 선택/대체 제안)는
--       정하지 않았다. 그래서 부모 주문의 상태는 하위 요청에서 "계산만" 하고, 자동으로 다른 요청을 취소·확정하지 않는다.
--         pending   = 아직 응답을 기다리는 하위 요청이 있음
--         confirmed = 모든 하위 요청이 확정
--         partial   = 응답이 모두 끝났고, 확정과 거절·취소가 섞여 있음 (고객 결정이 필요한 상태)
--         closed    = 확정된 요청이 하나도 없음

create table public.product_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete restrict,
  event_day date not null,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index product_orders_customer_idx on public.product_orders (customer_id, created_at desc);
alter table public.product_orders enable row level security;
revoke all on public.product_orders from public, anon, authenticated;
create trigger product_orders_no_update before update on public.product_orders
  for each row execute function private.block_mutation();
create trigger product_orders_no_delete before delete on public.product_orders
  for each row execute function private.block_mutation();

create table public.product_order_items (
  order_id uuid not null references public.product_orders (id) on delete restrict,
  reservation_id uuid not null unique references public.product_reservations (id) on delete restrict,
  position smallint not null check (position between 0 and 4),
  primary key (order_id, reservation_id),
  unique (order_id, position)
);
alter table public.product_order_items enable row level security;
revoke all on public.product_order_items from public, anon, authenticated;
create trigger product_order_items_no_update before update on public.product_order_items
  for each row execute function private.block_mutation();
create trigger product_order_items_no_delete before delete on public.product_order_items
  for each row execute function private.block_mutation();

-- 부모 주문 상태 계산 (하위 요청 상태 목록 → 상태)
create function private.order_status(p_statuses text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when 'requested' = any (p_statuses) then 'pending'
    when not ('accepted' = any (p_statuses)) then 'closed'
    when 'declined' = any (p_statuses) or 'cancelled' = any (p_statuses) then 'partial'
    else 'confirmed'
  end
$$;
revoke all on function private.order_status(text[]) from public, anon, authenticated;

-- 고객: 여러 상품을 한 번에 요청 (한 상품만 담아도 주문 1건으로 기록) ----------------------------------------
-- p_items: [{"slug": "...", "options": ["옵션명", ...]}] (1~5개, 상품 중복 불가)
-- 하나라도 조건이 맞지 않으면 전체가 만들어지지 않는다(원자적).
create function public.customer_request_order(p_items jsonb, p_day date, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  v_order uuid;
  v_res uuid;
  v_count integer;
  v_pos smallint := 0;
  it jsonb;
  v_slugs text[];
  v_opts text[];
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception '담은 상품 정보가 올바르지 않아요' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count < 1 or v_count > 5 then raise exception '한 번에 1~5개 상품을 요청할 수 있어요' using errcode = '22023'; end if;
  select array_agg(e ->> 'slug') into v_slugs from jsonb_array_elements(p_items) e;
  if exists (select 1 from unnest(v_slugs) s where s is null or s = '') then
    raise exception '상품 정보가 올바르지 않아요' using errcode = '22023';
  end if;
  if (select count(distinct s) from unnest(v_slugs) s) <> v_count then
    raise exception '같은 상품을 두 번 담을 수 없어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then raise exception '요청 내용은 1000자까지 적을 수 있어요' using errcode = '22023'; end if;
  if p_day is null then raise exception '행사 날짜를 골라 주세요' using errcode = '22023'; end if;

  insert into public.product_orders (customer_id, event_day, note) values (v_user, p_day, v_note) returning id into v_order;
  for it in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it -> 'options') = 'array' then
      select coalesce(array_agg(x), '{}') into v_opts from jsonb_array_elements_text(it -> 'options') x;
    else
      v_opts := '{}';
    end if;
    -- 상품별 확인(공개 상품·열린 날짜·옵션·중복·본인 상품 아님)은 S7 함수가 그대로 수행한다
    v_res := public.customer_request_reservation(it ->> 'slug', p_day, v_opts, v_note);
    insert into public.product_order_items (order_id, reservation_id, position) values (v_order, v_res, v_pos);
    v_pos := v_pos + 1;
  end loop;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'order.request', 'product_order', v_order, jsonb_build_object('event_day', p_day, 'items', v_count));
  return v_order;
end;
$$;

-- 고객: 내 주문 (부모 + 하위 요청 상태) ---------------------------------------------------------------------
create function public.my_orders()
returns table (
  order_id uuid, event_day date, note text, created_at timestamptz, status text, items jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.event_day, o.note, o.created_at,
         private.order_status(array_agg(r.status order by i.position)),
         jsonb_agg(jsonb_build_object(
           'reservation_id', r.id, 'product_slug', p.slug, 'product_title', r.product_title,
           'provider_name', pp.display_name, 'status', r.status, 'provider_note', r.provider_note,
           'starting_price', r.starting_price, 'options', r.selected_options) order by i.position)
    from public.product_orders o
    join public.product_order_items i on i.order_id = o.id
    join public.product_reservations r on r.id = i.reservation_id
    join public.products p on p.id = r.product_id
    join public.provider_profiles pp on pp.user_id = r.provider_id
   where o.customer_id = auth.uid()
   group by o.id
   order by o.created_at desc
   limit 50
$$;

revoke all on function public.customer_request_order(jsonb, date, text) from public, anon;
grant execute on function public.customer_request_order(jsonb, date, text) to authenticated;
revoke all on function public.my_orders() from public, anon;
grant execute on function public.my_orders() to authenticated;
