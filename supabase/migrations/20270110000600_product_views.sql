-- 상품별 하루 조회 수 (D-074). 숫자만 저장한다: 누가, 어디서, 어떤 기기로 봤는지는 저장하지 않는다
-- 보관 기간은 아직 정하지 않았다. 정하기 전에는 지우지 않는다
create table public.product_view_days (
  product_id uuid not null references public.products (id) on delete cascade,
  day date not null,
  views integer not null default 0 check (views >= 0),
  primary key (product_id, day)
);
alter table public.product_view_days enable row level security;
revoke all on public.product_view_days from public, anon, authenticated;

-- 서버만 부를 수 있다. 상품의 메이트와 팀원, 관리자가 본 것은 세지 않는다 (p_viewer는 비교만 하고 저장하지 않는다)
create function public.record_product_view(p_slug text, p_viewer uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.products where slug = p_slug;
  if v_id is null or not private.product_is_public(v_id) then return false; end if;
  if p_viewer is not null and (p_viewer in (select private.product_participants(v_id)) or exists (select 1 from public.user_roles where user_id = p_viewer and role = 'admin')) then return false; end if;
  insert into public.product_view_days as d (product_id, day, views) values (v_id, (now() at time zone 'Asia/Seoul')::date, 1)
  on conflict (product_id, day) do update set views = d.views + 1;
  return true;
end;
$$;
revoke all on function public.record_product_view(text, uuid) from public, anon, authenticated;
grant execute on function public.record_product_view(text, uuid) to service_role;

-- 메이트: 내 상품의 최근 30일, 날짜별
create function public.my_product_views()
returns table (product_id uuid, day date, views integer)
language sql stable security definer set search_path = '' as $$
  select v.product_id, v.day, v.views from public.product_view_days v join public.products p on p.id = v.product_id
   where p.provider_id = auth.uid() and v.day > (now() at time zone 'Asia/Seoul')::date - 30 order by v.day desc
$$;
revoke all on function public.my_product_views() from public, anon;
grant execute on function public.my_product_views() to authenticated;

-- 관리자: 상품별 합계
create function public.admin_product_views()
returns table (product_id uuid, last_7 bigint, last_30 bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select v.product_id, coalesce(sum(v.views) filter (where v.day > v_today - 7), 0), coalesce(sum(v.views) filter (where v.day > v_today - 30), 0), sum(v.views)
                 from public.product_view_days v group by v.product_id;
end;
$$;
revoke all on function public.admin_product_views() from public, anon;
grant execute on function public.admin_product_views() to authenticated;
