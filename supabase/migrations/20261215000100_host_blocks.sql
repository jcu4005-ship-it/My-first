-- ============================================================================
-- 메이트의 참가자 차단
--  - 메이트는 자기 프로그램에 신청한 사람(신청 건 기준)을 차단할 수 있음. 참가자 ID·이메일은 메이트에게 보이지 않으므로 '신청 건'으로 지정
--  - 차단된 사람은 그 메이트의 모든 프로그램에 새로 신청할 수 없음 (이미 있는 신청은 그대로 → 필요하면 신청 취소·일정 취소로 따로 처리)
--  - 표에 직접 접근 없음, 모두 함수로만. 차단 사실은 차단된 사람에게 알리지 않음(신청 시 일반 안내 문구)
-- ============================================================================

create table public.host_blocks (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  blocked_user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint host_blocks_not_self check (host_id <> blocked_user_id),
  constraint host_blocks_unique unique (host_id, blocked_user_id)
);
create index host_blocks_host_idx on public.host_blocks (host_id, created_at desc);

alter table public.host_blocks enable row level security;
revoke all on public.host_blocks from public, anon, authenticated;
-- 정책 없음 = 표 직접 접근 불가. 아래 함수로만 읽고 씀.

-- 메이트: 신청 건으로 참가자 차단 -------------------------------------------------
create function public.host_block_booker(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if auth.uid() is null or not private.has_role('host') then
    raise exception '메이트만 사용할 수 있습니다' using errcode = '42501';
  end if;
  select b.user_id into v_user
  from public.bookings b
  join public.meetup_sessions s on s.id = b.session_id
  join public.meetups m on m.id = s.meetup_id
  where b.id = p_booking_id and m.host_id = auth.uid();
  if v_user is null then
    raise exception '내 프로그램의 신청만 차단할 수 있어요' using errcode = 'P0002';
  end if;
  if v_user = auth.uid() then
    raise exception '본인은 차단할 수 없어요' using errcode = '22023';
  end if;
  insert into public.host_blocks (host_id, blocked_user_id) values (auth.uid(), v_user)
  on conflict (host_id, blocked_user_id) do nothing;
end;
$$;
revoke all on function public.host_block_booker(uuid) from public, anon;
grant execute on function public.host_block_booker(uuid) to authenticated;

-- 메이트: 내 차단 목록 (닉네임만) ---------------------------------------------------
create function public.host_blocked_list()
returns table (block_id uuid, nickname text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select hb.id, p.nickname, hb.created_at
  from public.host_blocks hb
  join public.profiles p on p.id = hb.blocked_user_id
  where hb.host_id = auth.uid() and private.has_role('host')
  order by hb.created_at desc
$$;
revoke all on function public.host_blocked_list() from public, anon;
grant execute on function public.host_blocked_list() to authenticated;

-- 메이트: 차단 해제 ------------------------------------------------------------------
create function public.host_unblock(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_role('host') then
    raise exception '메이트만 사용할 수 있습니다' using errcode = '42501';
  end if;
  delete from public.host_blocks where id = p_block_id and host_id = auth.uid();
end;
$$;
revoke all on function public.host_unblock(uuid) from public, anon;
grant execute on function public.host_unblock(uuid) to authenticated;

-- 신청이 들어올 때 차단 여부 확인 (book_session 은 건드리지 않음) -------------------------
create function private.deny_blocked_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.meetup_sessions s
    join public.meetups m on m.id = s.meetup_id
    join public.host_blocks hb on hb.host_id = m.host_id
    where s.id = new.session_id and hb.blocked_user_id = new.user_id
  ) then
    raise exception '지금은 이 프로그램에 신청할 수 없어요' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger bookings_deny_blocked before insert on public.bookings
  for each row execute function private.deny_blocked_booking();
