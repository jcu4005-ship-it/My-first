-- 이메일 알림을 켜기 전에 고칠 것 (D-076). 이메일 알림은 계속 꺼져 있다
-- 1) 시도는 어떤 경우에도 5번까지 2) 하루 한도를 발송 서비스와 같은 기준으로 세고, 한도를 넘으면 그날은 멈춘다 3) 반송된 주소에는 보내지 않는다

-- 표에서 한 번 더 막는다: 여섯 번째 시도는 저장될 수 없다
alter table public.notification_emails add constraint notification_emails_attempts_max check (attempts between 0 and 5);
-- 보냄(status = sent)은 발송 서비스가 받았다는 뜻이고, 실제로 닿았는지는 여기에 적는다
alter table public.notification_emails add column delivery text check (delivery in ('delivered', 'bounced', 'complained', 'suppressed')), add column delivery_at timestamptz;
create index notification_emails_provider on public.notification_emails (provider_id) where provider_id is not null;

-- 하루 시도 수. 발송 서비스가 세는 날(UTC, 한국 시각 오전 9시에 바뀜)에 맞춘다
create table public.notification_email_days (
  day date primary key,
  tries integer not null default 0 check (tries >= 0),
  stopped boolean not null default false -- 발송 서비스가 한도를 넘었다고 답한 날. 다음 날까지 보내지 않는다
);
alter table public.notification_email_days enable row level security;
revoke all on public.notification_email_days from public, anon, authenticated;

-- 반송되거나 스팸으로 신고된 주소. 주소는 적지 않고 비교용 값만 둔다. 회원이 주소를 바꾸면 저절로 풀린다
create table public.email_blocks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  address_hash text not null,
  reason text not null check (reason in ('bounced', 'complained', 'suppressed')),
  created_at timestamptz not null default now()
);
alter table public.email_blocks enable row level security;
revoke all on public.email_blocks from public, anon, authenticated;

create function private.email_hash(p_address text)
returns text language sql immutable set search_path = '' as $$ select encode(extensions.digest(lower(btrim(p_address)), 'sha256'), 'hex') $$;
revoke all on function private.email_hash(text) from public, anon, authenticated;

create or replace function public.claim_notification_emails(p_limit integer, p_daily_cap integer)
returns table (email_id bigint, kind text, link text, address text, attempt integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_room integer;
  v_day date := (now() at time zone 'UTC')::date;
  d public.notification_email_days;
  v_ids bigint[];
begin
  if not coalesce((select s.email_notifications_enabled from public.app_settings s where s.id), false) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('claim_notification_emails', 0));
  update public.notification_emails e set status = 'failed', error = 'expired' where e.status in ('pending', 'sending') and e.expires_at <= now();
  -- 다섯 번째 시도를 하다가 서버가 멈춘 것: 다시 주지 않고 끝낸다
  update public.notification_emails e set status = 'failed', error = 'gave_up' where e.status = 'sending' and e.attempts >= 5 and e.claimed_at < now() - interval '10 minutes';
  -- 안내 메일은 한 사람에게 하나만 (동시에 두 개가 쌓였으면 나중 것을 뺀다)
  update public.notification_emails e set status = 'skipped', error = 'merged'
   where e.status = 'pending' and private.email_rule(e.kind) = 'digest'
     and exists (select 1 from public.notification_emails o where o.user_id = e.user_id and o.status = 'pending' and private.email_rule(o.kind) = 'digest' and o.id < e.id);
  -- 그 사이 사이트에서 읽었거나 받을 사람이 없으면 보내지 않는다 (안내 메일은 읽지 않은 안내가 하나라도 있으면 보낸다)
  update public.notification_emails e set status = 'skipped', error = case when x.seen then 'already_read' when x.blocked then 'blocked' else 'no_recipient' end
    from (select q.id, case when private.email_rule(q.kind) = 'digest'
                 then not exists (select 1 from public.notifications m where m.user_id = q.user_id and m.read_at is null and private.email_rule(m.kind) = 'digest')
                 else n.read_at is not null end as seen,
                 exists (select 1 from public.email_blocks b join auth.users u on u.id = b.user_id where b.user_id = q.user_id and b.address_hash = private.email_hash(u.email)) as blocked
            from public.notification_emails q join public.notifications n on n.id = q.notification_id
           where (q.status = 'pending' and q.next_at <= now()) or (q.status = 'sending' and q.claimed_at < now() - interval '10 minutes')) x
   where x.id = e.id and e.status in ('pending', 'sending')
     and ((x.seen and e.status = 'pending') or x.blocked
          or not exists (select 1 from public.profiles p join auth.users u on u.id = p.id where p.id = e.user_id and p.status = 'active' and u.email_confirmed_at is not null and u.email <> ''));
  insert into public.notification_email_days (day) values (v_day) on conflict do nothing;
  select * into d from public.notification_email_days where day = v_day for update;
  if d.stopped then return; end if;
  v_room := least(greatest(coalesce(p_limit, 0), 0), 50, greatest(coalesce(p_daily_cap, 0) - d.tries, 0));
  with due as (
    select e.id from public.notification_emails e
     where (e.status = 'pending' and e.next_at <= now())
        or (e.status = 'sending' and e.claimed_at < now() - interval '10 minutes') -- 보내다가 멈춘 것
     order by e.next_at, e.id limit v_room for update skip locked
  ), took as (
    update public.notification_emails e set status = 'sending', claimed_at = now(), attempts = e.attempts + 1 from due where e.id = due.id returning e.id
  )
  select coalesce(array_agg(took.id), '{}') into v_ids from took;
  update public.notification_email_days set tries = tries + cardinality(v_ids) where day = v_day;
  return query
    select t.id, t.kind, n.link, u.email::text, t.attempts
      from public.notification_emails t join public.notifications n on n.id = t.notification_id join auth.users u on u.id = t.user_id
     where t.id = any (v_ids) order by t.id;
end;
$$;

-- 결과. quota: 발송 서비스의 하루 한도를 넘음(다음 날 다시), release: 가져갔지만 보내 보지 않음(시도로 세지 않음)
create or replace function public.finish_notification_email(p_id bigint, p_result text, p_provider_id text default null, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e public.notification_emails;
  v_day date := (now() at time zone 'UTC')::date;
  v_tomorrow timestamptz := (v_day + 1 + time '00:10') at time zone 'UTC';
  v_status text;
begin
  if p_result is null or p_result not in ('sent', 'retry', 'failed', 'skipped', 'quota', 'release') then raise exception 'bad result' using errcode = '22023'; end if;
  select * into e from public.notification_emails where id = p_id for update;
  if not found or e.status <> 'sending' then return; end if;
  if p_result = 'quota' then
    insert into public.notification_email_days (day, stopped) values (v_day, true) on conflict (day) do update set stopped = true;
  end if;
  if p_result = 'release' then
    update public.notification_email_days set tries = greatest(tries - 1, 0) where day = (e.claimed_at at time zone 'UTC')::date;
    update public.notification_emails set status = 'pending', attempts = e.attempts - 1,
           next_at = case when (select d.stopped from public.notification_email_days d where d.day = v_day) then v_tomorrow else now() end where id = p_id;
  elsif p_result in ('retry', 'quota') and e.attempts < 5 then
    update public.notification_emails set status = 'pending', error = left(p_error, 60),
           next_at = case when p_result = 'quota' then v_tomorrow else now() + (array[1, 5, 30, 120])[e.attempts] * interval '1 minute' end where id = p_id;
  else
    v_status := case when p_result in ('retry', 'quota') then 'failed' else p_result end;
    update public.notification_emails set status = v_status, error = left(p_error, 60),
           provider_id = left(p_provider_id, 100), sent_at = case when p_result = 'sent' then now() end where id = p_id;
    -- 보내는 주소나 키가 잘못되면 모두 실패한다. 한 시간에 5통이 실패하면 관리자에게 하루 한 번 알린다
    if v_status = 'failed'
       and (select count(*) from public.notification_emails f where f.status = 'failed' and f.error like 'http%' and f.claimed_at > now() - interval '1 hour') >= 5
       and not exists (select 1 from public.notifications n where n.kind = 'admin.email_failing' and n.created_at > now() - interval '24 hours') then
      perform private.notify_admins('admin.email_failing', '메일 발송이 계속 실패하고 있어요', '발송 기록과 보내는 주소 설정을 확인해 주세요', '/admin/emails');
    end if;
  end if;
end;
$$;

-- 발송 서비스가 알려 준 결과. 같은 소식이 두 번 오거나 순서가 바뀌어도 결과가 같다
-- 가입 메일처럼 대기줄에 없는 메일이 반송돼도 그 주소는 막는다
create function public.record_email_event(p_provider_id text, p_type text, p_address text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_type is null or p_type not in ('delivered', 'bounced', 'complained', 'suppressed') then raise exception 'bad type' using errcode = '22023'; end if;
  update public.notification_emails set delivery = p_type, delivery_at = now()
   where provider_id = p_provider_id and (delivery is null or (delivery = 'delivered' and p_type <> 'delivered'));
  if p_type <> 'delivered' then
    insert into public.email_blocks (user_id, address_hash, reason)
    select u.id, private.email_hash(u.email), p_type from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = lower(btrim(p_address))
    on conflict (user_id) do update set address_hash = excluded.address_hash, reason = excluded.reason, created_at = now();
  end if;
end;
$$;
revoke all on function public.record_email_event(text, text, text) from public, anon, authenticated;
grant execute on function public.record_email_event(text, text, text) to service_role;

drop function public.admin_email_log();
create function public.admin_email_log()
returns table (email_id bigint, kind text, status text, attempts integer, error text, created_at timestamptz, next_at timestamptz, sent_at timestamptz, delivery text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select e.id, e.kind, e.status, e.attempts, e.error, e.created_at, e.next_at, e.sent_at, e.delivery
                 from public.notification_emails e order by (e.status = 'failed' or coalesce(e.delivery, 'delivered') <> 'delivered') desc, e.id desc limit 200;
end;
$$;
revoke all on function public.admin_email_log() from public, anon;
grant execute on function public.admin_email_log() to authenticated;

-- 관리자: 오늘 시도 수와 막힌 주소 수 (누구인지는 보여 주지 않는다)
create function public.admin_email_today()
returns table (tries integer, stopped boolean, blocked integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select coalesce(max(d.tries), 0), coalesce(bool_or(d.stopped), false),
      (select count(*)::integer from public.email_blocks b join auth.users u on u.id = b.user_id where b.address_hash = private.email_hash(u.email))
    from public.notification_email_days d where d.day = (now() at time zone 'UTC')::date;
end;
$$;
revoke all on function public.admin_email_today() from public, anon;
grant execute on function public.admin_email_today() to authenticated;
