-- 관심 상품(찜): 로그인한 고객이 공개 상품을 저장해 두고 모아 본다. 신규 테이블 1개 + 신규 함수만 추가.
create table public.product_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.product_favorites enable row level security;
revoke all on public.product_favorites from public, anon, authenticated;

create function public.toggle_product_favorite(p_slug text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  p public.products;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into p from public.products where slug = p_slug;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if exists (select 1 from public.product_favorites where user_id = v_user and product_id = p.id) then
    delete from public.product_favorites where user_id = v_user and product_id = p.id;
    return false;
  end if;
  if not private.product_is_public(p.id) then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if (select count(*) from public.product_favorites where user_id = v_user) >= 200 then
    raise exception '관심 상품은 200개까지 저장할 수 있어요' using errcode = '22023';
  end if;
  insert into public.product_favorites (user_id, product_id) values (v_user, p.id);
  return true;
end;
$$;

create function public.my_favorite_products()
returns table (slug text, title text, summary text, starting_price integer, provider_name text, provider_slug text, saved_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, v.title, v.summary, v.starting_price, pp.display_name, pp.slug, f.created_at
    from public.product_favorites f
    join public.products p on p.id = f.product_id
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
   where f.user_id = auth.uid() and p.status = 'active' and private.provider_is_listable(p.provider_id)
   order by f.created_at desc
   limit 200
$$;

create function public.is_product_favorite(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.product_favorites f join public.products p on p.id = f.product_id
                  where f.user_id = auth.uid() and p.slug = p_slug)
$$;

revoke all on function public.toggle_product_favorite(text) from public, anon;
grant execute on function public.toggle_product_favorite(text) to authenticated;
revoke all on function public.my_favorite_products() from public, anon;
grant execute on function public.my_favorite_products() to authenticated;
revoke all on function public.is_product_favorite(text) from public, anon;
grant execute on function public.is_product_favorite(text) to authenticated;
