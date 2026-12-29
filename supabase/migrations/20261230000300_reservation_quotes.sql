-- 확정 예약의 최종 금액 합의(견적): 사업자가 금액 제안 → 고객 수락/거절. 결제·정산 연동의 기준 금액이 된다.
-- 실제 결제·환불·정산은 구현하지 않는다(법무·세무·PG 검토 전). 신규 테이블 1개 + 신규 함수만 추가.

create table public.reservation_quotes (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  proposed_by uuid not null references public.profiles (id) on delete restrict,
  amount integer not null check (amount between 1000 and 1000000000),
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'rejected', 'withdrawn')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 예약당 대기 제안 1건, 합의된 금액 1건
create unique index reservation_quotes_one_proposed on public.reservation_quotes (reservation_id) where status = 'proposed';
create unique index reservation_quotes_one_accepted on public.reservation_quotes (reservation_id) where status = 'accepted';
create trigger reservation_quotes_set_updated_at before update on public.reservation_quotes
  for each row execute function private.set_updated_at();
alter table public.reservation_quotes enable row level security;
revoke all on public.reservation_quotes from public, anon, authenticated;
create trigger reservation_quotes_no_delete before delete on public.reservation_quotes
  for each row execute function private.block_mutation();

create function private.guard_reservation_quote()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.reservation_id, new.proposed_by, new.amount, new.note, new.created_at)
     is distinct from (old.reservation_id, old.proposed_by, old.amount, old.note, old.created_at) then
    raise exception '제안한 금액·내용은 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (old.status = 'proposed' and new.status in ('accepted', 'rejected', 'withdrawn')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_reservation_quote() from public, anon, authenticated;
create trigger reservation_quotes_guard before update on public.reservation_quotes
  for each row execute function private.guard_reservation_quote();

create function public.provider_propose_quote(p_reservation_id uuid, p_amount integer, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  r public.product_reservations;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 1000000000 then raise exception '금액은 1,000원 이상 10억 원 이하로 입력해 주세요' using errcode = '22023'; end if;
  if char_length(v_note) > 500 then raise exception '설명은 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and provider_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약에만 금액을 제안할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약에는 금액을 제안할 수 없어요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_quotes where reservation_id = r.id and status = 'accepted') then
    raise exception '이미 금액이 합의된 예약이에요' using errcode = '22023';
  end if;
  begin
    insert into public.reservation_quotes (reservation_id, proposed_by, amount, note) values (r.id, v_user, p_amount, nullif(v_note, '')) returning id into v_id;
  exception when unique_violation then
    raise exception '고객 응답을 기다리는 제안이 있어요. 철회한 뒤 다시 제안해 주세요' using errcode = '22023';
  end;
  perform private.notify(r.customer_id, 'quote.proposed', '최종 금액이 제안되었어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(p_amount, 'FM999,999,999,999') || '원', '/me/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'quote.propose', 'product_reservation', r.id, jsonb_build_object('amount', p_amount));
  return v_id;
end;
$$;

create function public.provider_withdraw_quote(p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.reservation_quotes;
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into q from public.reservation_quotes where id = p_quote_id and proposed_by = auth.uid() for update;
  if not found then raise exception '제안을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if q.status <> 'proposed' then raise exception '이미 처리된 제안이에요' using errcode = '22023'; end if;
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where id = q.id;
end;
$$;

create function public.customer_respond_quote(p_quote_id uuid, p_action text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  q public.reservation_quotes;
  r public.product_reservations;
  v_to text;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'reject') then raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023'; end if;
  select q0.* into q from public.reservation_quotes q0 join public.product_reservations r0 on r0.id = q0.reservation_id
   where q0.id = p_quote_id and r0.customer_id = v_user;
  if not found then raise exception '제안을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into r from public.product_reservations where id = q.reservation_id for update;
  select * into q from public.reservation_quotes where id = q.id for update;
  if q.status <> 'proposed' then raise exception '이미 처리된 제안이에요' using errcode = '22023'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약이 아니에요' using errcode = '22023'; end if;
  v_to := case p_action when 'accept' then 'accepted' else 'rejected' end;
  update public.reservation_quotes set status = v_to, responded_at = now() where id = q.id;
  perform private.notify(r.provider_id, 'quote.' || v_to,
    case v_to when 'accepted' then '금액 제안이 수락되었어요' else '금액 제안이 거절되었어요' end,
    '"' || left(r.product_title, 40) || '"', '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'quote.' || p_action, 'product_reservation', r.id, jsonb_build_object('amount', q.amount));
  return v_to;
end;
$$;

create function public.my_reservation_quotes()
returns table (quote_id uuid, reservation_id uuid, amount integer, note text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.reservation_id, q.amount, q.note, q.status, q.created_at
    from public.reservation_quotes q join public.product_reservations r on r.id = q.reservation_id
   where r.customer_id = auth.uid() and q.status <> 'withdrawn'
   order by q.created_at desc limit 200
$$;
create function public.provider_reservation_quotes()
returns table (quote_id uuid, reservation_id uuid, amount integer, note text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.reservation_id, q.amount, q.note, q.status, q.created_at
    from public.reservation_quotes q join public.product_reservations r on r.id = q.reservation_id
   where r.provider_id = auth.uid() and q.status <> 'withdrawn'
   order by q.created_at desc limit 200
$$;

revoke all on function public.provider_propose_quote(uuid, integer, text) from public, anon;
grant execute on function public.provider_propose_quote(uuid, integer, text) to authenticated;
revoke all on function public.provider_withdraw_quote(uuid) from public, anon;
grant execute on function public.provider_withdraw_quote(uuid) to authenticated;
revoke all on function public.customer_respond_quote(uuid, text) from public, anon;
grant execute on function public.customer_respond_quote(uuid, text) to authenticated;
revoke all on function public.my_reservation_quotes() from public, anon;
grant execute on function public.my_reservation_quotes() to authenticated;
revoke all on function public.provider_reservation_quotes() from public, anon;
grant execute on function public.provider_reservation_quotes() to authenticated;
