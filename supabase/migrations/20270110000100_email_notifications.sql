-- 이메일 알림 (D-074). 기본은 꺼짐: 스위치를 켜기 전에는 대기줄에 아무것도 쌓이지 않는다.
-- 사이트 안 알림(public.notifications)은 그대로 두고, 저장된 뒤 메일 대기줄에 한 줄을 더한다.
-- 메일 주소와 알림 본문은 대기줄에 복사하지 않는다 (보낼 때 주소만 읽고, 문구는 종류별로 정해 둔 것만 쓴다).

alter table public.app_settings add column email_notifications_enabled boolean not null default false;

create table public.notification_emails (
  id bigint generated always as identity primary key,
  notification_id bigint not null unique references public.notifications (id) on delete cascade, -- 알림 하나에 메일 하나
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  next_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_id text,
  error text check (char_length(error) <= 60), -- 사유 코드만. 주소나 본문은 적지 않는다
  created_at timestamptz not null default now()
);
create index notification_emails_due on public.notification_emails (next_at) where status in ('pending', 'sending');
create index notification_emails_user_digest on public.notification_emails (user_id, kind) where status = 'pending';
alter table public.notification_emails enable row level security;
revoke all on public.notification_emails from public, anon, authenticated;

-- 모아 보내는 안내 메일을 끈 사람 (거래에 꼭 필요한 메일은 끄지 않는다)
create table public.email_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  guide_mail boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.email_preferences enable row level security;
revoke all on public.email_preferences from public, anon, authenticated;

-- 종류별 보내는 때: now(바로), later(10분 안에 읽지 않으면), digest(다음 날 아침 한 번), null(메일 없음)
create function private.email_rule(p_kind text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('reservation.contact_shared', 'reservation.change_withdrawn', 'reservation.waiting_closed') then null
    when p_kind like 'reservation.%' or p_kind like 'quote.%' or p_kind like 'payment.%' or p_kind like 'dispute.%' or p_kind like 'inquiry.%' then 'now'
    when p_kind in ('admin.dispute_opened', 'admin.dispute_statement') then 'now'
    when p_kind in ('product.approved', 'product.rejected', 'product.revision_requested', 'product.suspended') then 'now'
    when p_kind in ('provider.approved', 'provider.rejected', 'provider.revision_requested', 'provider.suspended', 'support_reply') then 'now'
    when p_kind = 'chat.message' then 'later'
    when p_kind like 'event_plan.%' then 'digest'
  end
$$;
revoke all on function private.email_rule(text) from public, anon, authenticated;

create function private.queue_notification_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_rule text := private.email_rule(new.kind);
  v_at timestamptz := now();
begin
  if v_rule is null or not coalesce((select email_notifications_enabled from public.app_settings where id), false) then return new; end if;
  if v_rule = 'later' then v_at := now() + interval '10 minutes'; end if;
  if v_rule = 'digest' then
    if exists (select 1 from public.email_preferences where user_id = new.user_id and not guide_mail) then return new; end if;
    if exists (select 1 from public.notification_emails where user_id = new.user_id and status = 'pending' and private.email_rule(kind) = 'digest') then return new; end if;
    v_at := ((now() at time zone 'Asia/Seoul')::date + 1 + time '09:00') at time zone 'Asia/Seoul';
  end if;
  insert into public.notification_emails (notification_id, user_id, kind, next_at, expires_at)
  values (new.id, new.user_id, new.kind, v_at, v_at + interval '24 hours');
  return new;
exception when others then
  raise warning 'notification email queue failed: %', sqlstate; -- 메일 때문에 예약이 실패하면 안 된다
  return new;
end;
$$;
revoke all on function private.queue_notification_email() from public, anon, authenticated;
create trigger notifications_queue_email after insert on public.notifications
  for each row execute function private.queue_notification_email();

-- 보낼 것을 가져간다. 서버 비밀키로만 부를 수 있고, 동시에 여러 번 불러도 같은 메일을 두 번 주지 않는다
create function public.claim_notification_emails(p_limit integer, p_daily_cap integer)
returns table (email_id bigint, kind text, link text, address text, attempt integer)
language plpgsql security definer set search_path = '' as $$
declare v_room integer;
begin
  if not coalesce((select s.email_notifications_enabled from public.app_settings s where s.id), false) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('claim_notification_emails', 0));
  update public.notification_emails e set status = 'failed', error = 'expired' where e.status in ('pending', 'sending') and e.expires_at <= now();
  -- 안내 메일은 한 사람에게 하나만 (동시에 두 개가 쌓였으면 나중 것을 뺀다)
  update public.notification_emails e set status = 'skipped', error = 'merged'
   where e.status = 'pending' and private.email_rule(e.kind) = 'digest'
     and exists (select 1 from public.notification_emails o where o.user_id = e.user_id and o.status = 'pending' and private.email_rule(o.kind) = 'digest' and o.id < e.id);
  -- 그 사이 사이트에서 읽었거나 받을 사람이 없으면 보내지 않는다 (안내 메일은 읽지 않은 안내가 하나라도 있으면 보낸다)
  update public.notification_emails e set status = 'skipped', error = case when x.seen then 'already_read' else 'no_recipient' end
    from (select q.id, case when private.email_rule(q.kind) = 'digest'
                 then not exists (select 1 from public.notifications m where m.user_id = q.user_id and m.read_at is null and private.email_rule(m.kind) = 'digest')
                 else n.read_at is not null end as seen
            from public.notification_emails q join public.notifications n on n.id = q.notification_id
           where q.status = 'pending' and q.next_at <= now()) x
   where x.id = e.id and e.status = 'pending'
     and (x.seen
          or not exists (select 1 from public.profiles p join auth.users u on u.id = p.id where p.id = e.user_id and p.status = 'active' and u.email_confirmed_at is not null and u.email <> ''));
  v_room := least(greatest(coalesce(p_limit, 0), 0), 50,
    greatest(coalesce(p_daily_cap, 0) - (select count(*) from public.notification_emails e
       where e.claimed_at >= ((now() at time zone 'Asia/Seoul')::date::timestamp at time zone 'Asia/Seoul'))::integer, 0));
  return query
    with due as (
      select e.id from public.notification_emails e
       where (e.status = 'pending' and e.next_at <= now())
          or (e.status = 'sending' and e.claimed_at < now() - interval '10 minutes') -- 보내다가 멈춘 것
       order by e.next_at, e.id limit v_room for update skip locked
    ), took as (
      update public.notification_emails e set status = 'sending', claimed_at = now(), attempts = e.attempts + 1 from due where e.id = due.id returning e.*
    )
    select t.id, t.kind, n.link, u.email::text, t.attempts
      from took t join public.notifications n on n.id = t.notification_id join auth.users u on u.id = t.user_id order by t.id;
end;
$$;
revoke all on function public.claim_notification_emails(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_notification_emails(integer, integer) to service_role;

-- 결과를 적는다. 다시 보낼 것은 1분, 5분, 30분, 2시간 뒤. 다섯 번째 실패에서 멈춘다
create function public.finish_notification_email(p_id bigint, p_result text, p_provider_id text default null, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.notification_emails;
begin
  if p_result is null or p_result not in ('sent', 'retry', 'failed', 'skipped') then raise exception 'bad result' using errcode = '22023'; end if;
  select * into e from public.notification_emails where id = p_id for update;
  if not found or e.status <> 'sending' then return; end if;
  if p_result = 'retry' and e.attempts < 5 then
    update public.notification_emails set status = 'pending', error = left(p_error, 60), next_at = now() + (array[1, 5, 30, 120])[e.attempts] * interval '1 minute' where id = p_id;
  else
    update public.notification_emails set status = case when p_result = 'retry' then 'failed' else p_result end, error = left(p_error, 60),
           provider_id = left(p_provider_id, 100), sent_at = case when p_result = 'sent' then now() end where id = p_id;
  end if;
end;
$$;
revoke all on function public.finish_notification_email(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.finish_notification_email(bigint, text, text, text) to service_role;

-- 관리자: 켜고 끄기 (사유 필수, 기록). 끄면 기다리던 메일도 보내지 않는다
create function public.admin_set_email_notifications(p_enabled boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old boolean;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if p_enabled is null then raise exception '켜기 또는 끄기를 골라 주세요' using errcode = '22023'; end if;
  if char_length(v_reason) not between 5 and 200 then raise exception '사유를 5자 이상 200자 이하로 적어 주세요' using errcode = '22023'; end if;
  select email_notifications_enabled into v_old from public.app_settings where id for update;
  if v_old = p_enabled then return; end if;
  update public.app_settings set email_notifications_enabled = p_enabled, updated_at = now(), updated_by = auth.uid() where id;
  if not p_enabled then
    update public.notification_emails set status = 'skipped', error = 'turned_off' where status = 'pending';
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, before, after, reason)
  values (auth.uid(), 'admin', 'settings.email', 'app_settings', jsonb_build_object('email_notifications_enabled', v_old), jsonb_build_object('email_notifications_enabled', p_enabled), v_reason);
end;
$$;
revoke all on function public.admin_set_email_notifications(boolean, text) from public, anon;
grant execute on function public.admin_set_email_notifications(boolean, text) to authenticated;

-- 관리자: 발송 기록 (주소는 보여 주지 않는다)
create function public.admin_email_log()
returns table (email_id bigint, kind text, status text, attempts integer, error text, created_at timestamptz, next_at timestamptz, sent_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select e.id, e.kind, e.status, e.attempts, e.error, e.created_at, e.next_at, e.sent_at
                 from public.notification_emails e order by (e.status = 'failed') desc, e.id desc limit 200;
end;
$$;
revoke all on function public.admin_email_log() from public, anon;
grant execute on function public.admin_email_log() to authenticated;

create function public.my_guide_mail()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select guide_mail from public.email_preferences where user_id = auth.uid()), true)
$$;
revoke all on function public.my_guide_mail() from public, anon;
grant execute on function public.my_guide_mail() to authenticated;

create function public.set_my_guide_mail(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  insert into public.email_preferences (user_id, guide_mail) values (auth.uid(), coalesce(p_on, true))
  on conflict (user_id) do update set guide_mail = excluded.guide_mail, updated_at = now();
  if not coalesce(p_on, true) then
    update public.notification_emails set status = 'skipped', error = 'opted_out' where user_id = auth.uid() and status = 'pending' and private.email_rule(kind) = 'digest';
  end if;
end;
$$;
revoke all on function public.set_my_guide_mail(boolean) from public, anon;
grant execute on function public.set_my_guide_mail(boolean) to authenticated;

-- 빠져 있던 사이트 안 알림 1: 고객이 취소·날짜 변경 요청을 거둬들이면 메이트에게 (예약이 취소되며 함께 정리된 요청은 알리지 않는다)
create function private.notify_change_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.product_reservations;
begin
  if new.status = 'withdrawn' and old.status = 'pending' and auth.uid() = new.requested_by then
    select * into r from public.product_reservations where id = new.reservation_id;
    if r.status = 'accepted' then
      perform private.notify(r.provider_id, 'reservation.change_withdrawn',
        case new.kind when 'cancel' then '고객이 취소 요청을 거둬들였어요' else '고객이 날짜 변경 요청을 거둬들였어요' end,
        '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' 예약은 그대로예요', '/provider/reservations?tab=confirmed');
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.notify_change_withdrawn() from public, anon, authenticated;
create trigger reservation_change_requests_notify_withdrawn after update of status on public.reservation_change_requests
  for each row execute function private.notify_change_withdrawn();

-- 빠져 있던 사이트 안 알림 2: 분쟁에 상대방 의견이 등록되면 신고한 사람과 관리자에게
create function private.notify_dispute_statement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.counter_statement is null and new.counter_statement is not null then
    perform private.notify(new.opened_by, 'dispute.statement', '신고에 상대방 의견이 등록되었어요', '신고 내역에서 확인할 수 있어요', '/me/disputes');
    perform private.notify_admins('admin.dispute_statement', '분쟁에 상대방 의견이 등록되었어요', '운영 화면에서 확인해 주세요', '/admin/disputes');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_dispute_statement() from public, anon, authenticated;
create trigger product_disputes_notify_statement after update of counter_statement on public.product_disputes
  for each row execute function private.notify_dispute_statement();
