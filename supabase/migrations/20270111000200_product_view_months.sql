-- 상품 조회 수 보관 (D-075, 대표 결정 B안): 최근 13개월은 날짜별, 그보다 오래된 달은 상품별 월 합계로 줄여 계속 보관
-- 저장하는 것은 상품, 달, 숫자뿐이다
create table public.product_view_months (
  product_id uuid not null references public.products (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  views bigint not null check (views >= 0),
  primary key (product_id, month)
);
alter table public.product_view_months enable row level security;
revoke all on public.product_view_months from public, anon, authenticated;

-- 지운 줄만 그대로 더한다. 한 문장이라 중간에 멈추면 둘 다 취소되고, 여러 번 실행하거나 겹쳐도 같은 줄을 두 번 더하지 않는다
-- 달을 쪼개지 않도록 이번 달과 지난 13개월을 통째로 남긴다
create function private.roll_up_product_views(p_today date default (now() at time zone 'Asia/Seoul')::date)
returns integer language sql security definer set search_path = '' as $$
  with old as (
    delete from public.product_view_days where day < (date_trunc('month', p_today) - interval '13 months')::date
    returning product_id, date_trunc('month', day)::date as month, views
  ), moved as (
    insert into public.product_view_months as m (product_id, month, views)
    select product_id, month, sum(views) from old group by product_id, month
    on conflict (product_id, month) do update set views = m.views + excluded.views
    returning 1
  )
  select count(*)::integer from old
$$;
revoke all on function private.roll_up_product_views(date) from public, anon, authenticated;

-- 관리자 누적 합계가 줄어 보이지 않도록 월 합계도 더한다 (최근 7일, 30일은 그대로)
create or replace function public.admin_product_views()
returns table (product_id uuid, last_7 bigint, last_30 bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    select v.product_id, coalesce(sum(v.views) filter (where v.day > v_today - 7), 0)::bigint, coalesce(sum(v.views) filter (where v.day > v_today - 30), 0)::bigint, sum(v.views)::bigint
      from (select d.product_id, d.day, d.views::bigint as views from public.product_view_days d
            union all select m.product_id, m.month, m.views from public.product_view_months m) v
     group by v.product_id;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('roundi-roll-up-views', '10 19 * * *', 'select private.roll_up_product_views()'); -- 매일 새벽 4시 10분. 옮길 것이 없으면 아무 일도 하지 않는다
  end if;
end;
$$;
