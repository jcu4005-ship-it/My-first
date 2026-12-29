-- 팀 상품: 대표 전문가의 상품 1개에 다른 전문가가 구성원으로 참여한다 (예: 사회자 + 축가 가수).
-- 상품·예약·날짜는 지금처럼 대표 전문가의 상품 하나로 관리되므로 구성원의 개인 상품과 데이터가 섞이지 않는다.
-- 구성원이 직접 수락해야만 고객에게 보인다. 구성원 간 정산 비율은 정하지 않았으므로 저장하지 않는다(추후 사업 결정).

create table public.product_team_members (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  member_id uuid not null references public.profiles (id) on delete restrict,
  role_note text not null default '' check (char_length(role_note) <= 60),
  status text not null default 'invited' check (status in ('invited', 'accepted', 'declined', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, member_id)
);
create index product_team_members_member_idx on public.product_team_members (member_id, status);
alter table public.product_team_members enable row level security;
revoke all on public.product_team_members from public, anon, authenticated;
create trigger product_team_members_set_updated_at before update on public.product_team_members
  for each row execute function private.set_updated_at();

create function public.provider_invite_team_member(p_product_id uuid, p_provider_slug text, p_role_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_title text;
  m public.provider_profiles;
  me public.provider_profiles;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  perform 1 from public.products where id = p_product_id and provider_id = v_user for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if char_length(btrim(coalesce(p_role_note, ''))) > 60 then raise exception '맡는 일은 60자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into m from public.provider_profiles where slug = btrim(coalesce(p_provider_slug, ''));
  if not found or not private.provider_is_listable(m.user_id) then
    raise exception '활동 중인 전문가를 찾을 수 없어요. 프로필 주소를 확인해 주세요' using errcode = 'P0002';
  end if;
  if m.user_id = v_user then raise exception '본인은 초대할 수 없어요' using errcode = '22023'; end if;
  if (select count(*) from public.product_team_members where product_id = p_product_id and status in ('invited', 'accepted') and member_id <> m.user_id) >= 4 then
    raise exception '팀 구성원은 최대 4명까지 초대할 수 있어요' using errcode = '22023';
  end if;
  if exists (select 1 from public.product_team_members where product_id = p_product_id and member_id = m.user_id and status in ('invited', 'accepted')) then
    raise exception '이미 초대한 전문가예요' using errcode = '22023';
  end if;
  insert into public.product_team_members (product_id, member_id, role_note) values (p_product_id, m.user_id, btrim(coalesce(p_role_note, '')))
  on conflict (product_id, member_id) do update set status = 'invited', role_note = excluded.role_note
  returning id into v_id;
  select * into me from public.provider_profiles where user_id = v_user;
  select title into v_title from public.product_versions where product_id = p_product_id and title <> '' order by version_no desc limit 1;
  perform private.notify(m.user_id, 'team.invited', '팀 상품에 초대받았어요', me.display_name || '님의 "' || left(coalesce(v_title, '새 상품'), 40) || '"', '/provider/team');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'team.invite', 'product', p_product_id, jsonb_build_object('member_id', m.user_id));
  return v_id;
end;
$$;

create function public.provider_respond_team_invite(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  t public.product_team_members;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into t from public.product_team_members where id = p_id and member_id = v_user for update;
  if not found then raise exception '초대를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if t.status <> 'invited' then raise exception '이미 처리된 초대예요' using errcode = '22023'; end if;
  if p_accept is null then raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023'; end if;
  if p_accept and not private.provider_is_listable(v_user) then
    raise exception '사업자 확인이 끝난 활동 중인 전문가만 수락할 수 있어요' using errcode = '42501';
  end if;
  update public.product_team_members set status = case when p_accept then 'accepted' else 'declined' end where id = t.id;
  perform private.notify((select provider_id from public.products where id = t.product_id), 'team.' || case when p_accept then 'accepted' else 'declined' end,
    case when p_accept then '팀 상품 초대를 수락했어요' else '팀 상품 초대를 거절했어요' end,
    (select display_name from public.provider_profiles where user_id = v_user), '/provider/products/' || t.product_id::text);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'team.respond', 'product', t.product_id, jsonb_build_object('accepted', p_accept));
end;
$$;

-- 대표 전문가가 구성원을 빼거나, 구성원이 스스로 나간다
create function public.provider_remove_team_member(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  t public.product_team_members;
  v_lead uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into t from public.product_team_members where id = p_id for update;
  select provider_id into v_lead from public.products where id = t.product_id;
  if t.id is null or v_user not in (t.member_id, v_lead) then raise exception '구성원을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if t.status not in ('invited', 'accepted') then raise exception '이미 빠진 구성원이에요' using errcode = '22023'; end if;
  update public.product_team_members set status = 'removed' where id = t.id;
  perform private.notify(case when v_user = v_lead then t.member_id else v_lead end, 'team.removed', '팀 상품 구성이 바뀌었어요', '팀 상품 구성원이 빠졌어요.',
    case when v_user = v_lead then '/provider/team' else '/provider/products/' || t.product_id::text end);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'team.remove', 'product', t.product_id, jsonb_build_object('member_id', t.member_id));
end;
$$;

create function public.my_product_team(p_product_id uuid)
returns table (id uuid, name text, slug text, category_name text, role_note text, status text)
language sql stable security definer set search_path = '' as $$
  select t.id, pp.display_name, pp.slug, c.name, t.role_note, t.status
    from public.product_team_members t
    join public.products p on p.id = t.product_id
    join public.provider_profiles pp on pp.user_id = t.member_id
    join public.provider_categories c on c.slug = pp.category_slug
   where t.product_id = p_product_id and t.status in ('invited', 'accepted', 'declined')
     and (p.provider_id = auth.uid() or private.is_admin())
   order by t.created_at
$$;

create function public.my_team_invites()
returns table (id uuid, product_title text, lead_name text, lead_slug text, role_note text, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, coalesce((select v.title from public.product_versions v where v.product_id = p.id and v.title <> '' order by (v.id = p.published_version_id) desc, v.version_no desc limit 1), '새 상품'),
         pp.display_name, pp.slug, t.role_note, t.status, t.created_at
    from public.product_team_members t
    join public.products p on p.id = t.product_id
    join public.provider_profiles pp on pp.user_id = p.provider_id
   where t.member_id = auth.uid() and t.status in ('invited', 'accepted')
   order by (t.status = 'invited') desc, t.created_at desc
$$;

-- 고객 공개용: 수락했고 지금 활동 중인 구성원만
create function public.public_product_team(p_slug text)
returns table (name text, slug text, headline text, category_name text, role_note text)
language sql stable security definer set search_path = '' as $$
  select pp.display_name, pp.slug, pp.headline, c.name, t.role_note
    from public.products p
    join public.product_team_members t on t.product_id = p.id and t.status = 'accepted'
    join public.provider_profiles pp on pp.user_id = t.member_id
    join public.provider_categories c on c.slug = pp.category_slug
   where p.slug = p_slug and private.product_is_public(p.id) and private.provider_is_listable(t.member_id)
   order by t.created_at
$$;

-- 상품이 담당하는 분야: 대표 분야 + 수락한 구성원의 분야
create function private.product_covers(p_product uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select array_agg(distinct s) from (
    select category_slug as s from public.products where id = p_product
    union
    select pp.category_slug from public.product_team_members t join public.provider_profiles pp on pp.user_id = t.member_id
     where t.product_id = p_product and t.status = 'accepted' and private.provider_is_listable(t.member_id)) x
$$;
revoke all on function public.provider_invite_team_member(uuid, text, text) from public, anon, authenticated;
grant execute on function public.provider_invite_team_member(uuid, text, text) to authenticated;
revoke all on function public.provider_respond_team_invite(uuid, boolean) from public, anon, authenticated;
grant execute on function public.provider_respond_team_invite(uuid, boolean) to authenticated;
revoke all on function public.provider_remove_team_member(uuid) from public, anon, authenticated;
grant execute on function public.provider_remove_team_member(uuid) to authenticated;
revoke all on function public.my_product_team(uuid) from public, anon, authenticated;
grant execute on function public.my_product_team(uuid) to authenticated;
revoke all on function public.my_team_invites() from public, anon, authenticated;
grant execute on function public.my_team_invites() to authenticated;
revoke all on function public.public_product_team(text) from public, anon, authenticated;
grant execute on function public.public_product_team(text) to anon, authenticated;
revoke all on function private.product_covers(uuid) from public, anon, authenticated;
