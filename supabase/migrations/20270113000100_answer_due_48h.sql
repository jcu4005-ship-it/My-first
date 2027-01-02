-- 메이트가 48시간 안에 답하지 않은 예약 요청 닫기 (D-078, 받은함 5차 Q10, 대표 승인 2027-01-02)
--  · 답변 기한 = 요청한 때부터 48시간과 행사 전날 오후 6시(한국 시각, 결제 기한과 같은 때) 중 빠른 때.
--  · 행사 전날 오후 6시가 2시간도 남지 않았거나 지났으면 요청한 때부터 2시간. 행사 당일을 넘기지 않는다.
--  · 결제를 받는 환경에서는 수락한 뒤 결제할 2시간이 필요하므로 행사 전날 오후 4시까지.
--  · 이 파일을 반영할 때 이미 기다리던 요청은 반영한 때부터 다시 48시간을 센다.
--  · 반영해도 바로 켜지지 않는다. app_settings.answer_deadline_enabled 가 꺼져 있으면 지금처럼 7일 규칙을 쓴다.
--    새 예약 요청 메일이 메이트에게 실제로 도착한 기록이 있어야 관리자가 켤 수 있다 (대표 조건 2027-01-02).
--    켜는 순간 기다리던 요청은 그때부터 48시간을 센다.
-- 지우는 데이터는 없다. 새 칸 3개(answer_deadline_enabled, answer_due_at, expired_at)와 함수 수정만 있다.

-- ── 0. 켜고 끄기 ──
alter table public.app_settings add column answer_deadline_enabled boolean not null default false;
comment on column public.app_settings.answer_deadline_enabled is '48시간 답변 기한. 꺼져 있으면 7일이 지나거나 행사일이 지난 요청만 닫는다';
create function public.answer_deadline_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select answer_deadline_enabled from public.app_settings where id), false)
$$;
revoke all on function public.answer_deadline_on() from public;
grant execute on function public.answer_deadline_on() to anon, authenticated, service_role;
-- 메이트가 메일을 받지 못하는데 기한만 흐르지 않게: 이메일 알림을 끄면 48시간 기한도 함께 꺼진다
create function private.answer_deadline_follows_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.email_notifications_enabled and not new.email_notifications_enabled then new.answer_deadline_enabled := false; end if;
  return new;
end;
$$;
revoke all on function private.answer_deadline_follows_email() from public, anon, authenticated;
create trigger app_settings_answer_deadline before update on public.app_settings
  for each row execute function private.answer_deadline_follows_email();

-- ── 1. 답변 기한 ──
create function private.answer_due(p_from timestamptz, p_day date)
returns timestamptz language sql stable set search_path = '' as $$
  select least(p_from + interval '48 hours',
               greatest(private.payment_cutoff(p_day), p_from + interval '2 hours'),
               (p_day + 1)::timestamp at time zone 'Asia/Seoul')
$$;
-- 실제로 답할 수 있는 마지막 때. 화면, 수락·거절, 자동 마감이 모두 이 값을 쓴다
create function private.answer_deadline(p_due timestamptz, p_day date)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when private.payment_required() then least(p_due, private.payment_cutoff(p_day) - interval '2 hours') else p_due end
$$;
revoke all on function private.answer_due(timestamptz, date) from public, anon, authenticated;
revoke all on function private.answer_deadline(timestamptz, date) from public, anon, authenticated;

alter table public.product_reservations add column answer_due_at timestamptz, add column expired_at timestamptz;
comment on column public.product_reservations.answer_due_at is '메이트의 답변 기한. 요청할 때 한 번 정한다 (이 칸이 생기기 전에 답이 끝난 예약에는 없다)';
comment on column public.product_reservations.expired_at is '답변 없이 기한이 지나 자동으로 마감된 때. 메이트가 거절한 예약과 구분한다';
-- 이미 기다리던 요청: 지금부터 센다
update public.product_reservations set answer_due_at = private.answer_due(now(), event_day) where status = 'requested';
alter table public.product_reservations add constraint product_reservations_answer_due_check check (status <> 'requested' or answer_due_at is not null);
alter table public.product_reservations add constraint product_reservations_expired_check check (expired_at is null or status = 'declined');

create function private.set_answer_due()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.answer_due_at := private.answer_due(new.requested_at, new.event_day);
  elsif new.answer_due_at is distinct from old.answer_due_at and coalesce(current_setting('app.answer_due_reset', true), '') <> 'on' then
    raise exception '답변 기한은 바꿀 수 없습니다' using errcode = '23514';
  elsif new.expired_at is distinct from old.expired_at and not (old.status = 'requested' and new.status = 'declined') then
    raise exception '마감 기록은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.set_answer_due() from public, anon, authenticated;
create trigger product_reservations_answer_due before insert or update on public.product_reservations
  for each row execute function private.set_answer_due();

-- ── 2. 기한이 지난 요청 닫기 (5분마다). 고객과 메이트에게 알린다 ──
create or replace function private.expire_stale_reservations()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, provider_id, product_title, event_day, requested_at, private.answer_deadline(answer_due_at, event_day) as due
      from public.product_reservations
     where status = 'requested'
       and case when public.answer_deadline_on() then private.answer_deadline(answer_due_at, event_day) <= now()
                else event_day < (now() at time zone 'Asia/Seoul')::date or requested_at < now() - interval '7 days' end
     order by requested_at
     for update skip locked
  loop
    update public.product_reservations
       set status = 'declined', provider_note = '답변 기한이 지나 자동으로 마감되었습니다', responded_at = now(), expired_at = now()
     where id = r.id;
    perform private.notify(r.customer_id, 'reservation.expired', '메이트의 답이 없어 요청이 마감되었습니다',
      '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'FMMM"월" FMDD"일"') || ' — 같은 날 예약할 수 있는 다른 메이트를 확인해 보세요.', '/me/reservations#r-' || r.id);
    perform private.notify(r.provider_id, 'reservation.answer_missed', '답변 기한이 지나 요청이 마감되었습니다',
      '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'FMMM"월" FMDD"일"') || ' — 받을 수 없는 날은 일정에서 미리 닫아 주세요.', '/provider/reservations?tab=past#r-' || r.id);
    insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
    values (null, 'system', 'reservation.expire', 'product_reservation', r.id,
            jsonb_build_object('status', 'requested', 'requested_at', r.requested_at),
            jsonb_build_object('status', 'declined', 'event_day', r.event_day, 'answer_due_at', r.due));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.expire_stale_reservations() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('roundi-expire-stale-reservations', '*/5 * * * *', 'select private.expire_stale_reservations()');
  end if;
end;
$$;

-- ── 3. 기한이 지난 요청에는 답할 수 없다 ──
CREATE OR REPLACE FUNCTION public.provider_respond_reservation(p_id uuid, p_action text, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  v_to text;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'decline') then
    raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;

  select * into r from public.product_reservations where id = p_id and provider_id = v_user;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform private.lock_product_day(r.product_id, r.event_day); -- 같은 메이트의 다른 상품과도 순서를 세운다
  -- 상품 단위로 직렬화: 같은 날짜의 동시 수락이 겹치지 않게 한다
  perform 1 from public.products where id = r.product_id for update;
  select * into r from public.product_reservations where id = p_id for update;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;
  -- 화면에 보인 기한이 지나면, 정리 작업이 돌기 전이라도 답할 수 없다
  if public.answer_deadline_on() and private.answer_deadline(r.answer_due_at, r.event_day) <= clock_timestamp() then
    raise exception '답변 기한이 지나 마감된 요청입니다' using errcode = '22023';
  end if;

  if p_action = 'accept' then
    if private.payment_required() then
      perform private.hold_for_payment(r.id, v_note);
      v_to := 'awaiting_payment';
    else
      perform private.confirm_reservation(r.id, v_note);
      v_to := 'accepted';
    end if;
  else
    update public.product_reservations set status = 'declined', provider_note = v_note, responded_at = now() where id = r.id;
    v_to := 'declined';
    perform private.notify(r.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                           '"' || left(r.product_title, 40) || '"' || case when v_note <> '' then ' — ' || left(v_note, 100) else '' end, '/me/reservations');
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.' || p_action, 'product_reservation', r.id,
          jsonb_build_object('status', 'requested'), jsonb_build_object('status', v_to, 'event_day', r.event_day));
  return v_to;
end;
$function$;

-- ── 4. 고객과 메이트 화면에 기한, 자동 마감 여부, 비슷한 메이트를 찾을 조건을 준다 (맨 뒤에 칸을 더해 지금 사이트와도 맞는다) ──
drop function public.my_reservations();
CREATE OR REPLACE FUNCTION public.my_reservations()
 RETURNS TABLE(id uuid, product_slug text, product_title text, provider_name text, event_day date, status text, selected_options jsonb, starting_price integer, customer_note text, provider_note text, requested_at timestamp with time zone, responded_at timestamp with time zone, answer_due_at timestamp with time zone, expired_at timestamp with time zone, provider_slug text, category_slug text, event_type_slug text, regions text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.id, p.slug, r.product_title, pp.display_name, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at,
         case when r.status = 'requested' and public.answer_deadline_on() then private.answer_deadline(r.answer_due_at, r.event_day) end, r.expired_at,
         pp.slug, p.category_slug, v.event_type_slug, v.regions
    from public.product_reservations r
    join public.products p on p.id = r.product_id
    join public.product_versions v on v.id = r.version_id
    join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.customer_id = auth.uid()
   order by (r.status = 'requested') desc, r.event_day desc, r.requested_at desc
   limit 100
$function$;
revoke all on function public.my_reservations() from public, anon;
grant execute on function public.my_reservations() to authenticated, service_role;

drop function public.provider_reservations(text);
CREATE OR REPLACE FUNCTION public.provider_reservations(p_status text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, product_id uuid, product_title text, customer_nickname text, event_day date, status text, selected_options jsonb, starting_price integer, customer_note text, provider_note text, requested_at timestamp with time zone, responded_at timestamp with time zone, is_past boolean, answer_due_at timestamp with time zone, expired_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.id, r.product_id, r.product_title, c.nickname, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at,
         r.event_day < (now() at time zone 'Asia/Seoul')::date,
         case when r.status = 'requested' and public.answer_deadline_on() then private.answer_deadline(r.answer_due_at, r.event_day) end, r.expired_at
    from public.product_reservations r
    join public.profiles c on c.id = r.customer_id
   where r.provider_id = auth.uid() and (p_status is null or r.status = p_status)
   order by (r.status = 'requested') desc,
            (r.event_day >= (now() at time zone 'Asia/Seoul')::date) desc,
            case when r.event_day >= (now() at time zone 'Asia/Seoul')::date then r.event_day end asc,
            r.event_day desc, r.requested_at
   limit 200
$function$;
revoke all on function public.provider_reservations(text) from public, anon;
grant execute on function public.provider_reservations(text) to authenticated, service_role;

-- ── 5. 관리자: 48시간 기한 켜고 끄기 (사유 필수, 기록) ──
create function public.admin_answer_deadline_ready()
returns table (enabled boolean, email_on boolean, delivered_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query select s.answer_deadline_enabled, s.email_notifications_enabled,
                      (select max(coalesce(e.delivery_at, e.sent_at)) from public.notification_emails e where e.kind = 'reservation.requested' and e.delivery = 'delivered')
                 from public.app_settings s where s.id;
end;
$$;
revoke all on function public.admin_answer_deadline_ready() from public, anon;
grant execute on function public.admin_answer_deadline_ready() to authenticated;

create function public.admin_set_answer_deadline(p_enabled boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  s public.app_settings;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if p_enabled is null then raise exception '켜기 또는 끄기를 골라 주세요' using errcode = '22023'; end if;
  if char_length(v_reason) not between 5 and 200 then raise exception '사유를 5자 이상 200자 이하로 적어 주세요' using errcode = '22023'; end if;
  select * into s from public.app_settings where id for update;
  if s.answer_deadline_enabled = p_enabled then return; end if;
  if p_enabled then
    if not s.email_notifications_enabled then raise exception '이메일 알림을 먼저 켜 주세요' using errcode = '22023'; end if;
    if not exists (select 1 from public.notification_emails where kind = 'reservation.requested' and delivery = 'delivered') then
      raise exception '새 예약 요청 메일이 메이트에게 도착한 기록이 아직 없습니다. 메일 발송 화면에서 "도착함"을 확인한 뒤 켜 주세요' using errcode = '22023';
    end if;
    -- 이미 기다리던 요청은 켠 때부터 48시간을 센다
    perform set_config('app.answer_due_reset', 'on', true);
    update public.product_reservations set answer_due_at = private.answer_due(now(), event_day) where status = 'requested';
    perform set_config('app.answer_due_reset', 'off', true);
  end if;
  update public.app_settings set answer_deadline_enabled = p_enabled, updated_at = now(), updated_by = auth.uid() where id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, before, after, reason)
  values (auth.uid(), 'admin', 'settings.answer_deadline', 'app_settings', jsonb_build_object('answer_deadline_enabled', s.answer_deadline_enabled), jsonb_build_object('answer_deadline_enabled', p_enabled), v_reason);
end;
$$;
revoke all on function public.admin_set_answer_deadline(boolean, text) from public, anon;
grant execute on function public.admin_set_answer_deadline(boolean, text) to authenticated;
