-- 예약 확정 후 연락처 교환: 확정(accepted)된 예약의 두 당사자만 서로의 연락처를 볼 수 있다. 신규 표·함수만 추가.
create table public.reservation_contacts (
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  contact text not null check (char_length(btrim(contact)) between 5 and 100),
  updated_at timestamptz not null default now(),
  primary key (reservation_id, user_id)
);
alter table public.reservation_contacts enable row level security;
revoke all on public.reservation_contacts from public, anon, authenticated;
create trigger reservation_contacts_no_delete before delete on public.reservation_contacts
  for each row execute function private.block_mutation();

create function public.set_reservation_contact(p_reservation_id uuid, p_contact text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.product_reservations;
  v_contact text := btrim(coalesce(p_contact, ''));
begin
  if auth.uid() is null then raise exception 'forbidden: 로그인이 필요합니다' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_reservation_id;
  if not found or auth.uid() not in (r.customer_id, r.provider_id) then
    raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if r.status <> 'accepted' then raise exception '확정된 예약에서만 연락처를 남길 수 있어요' using errcode = '23514'; end if;
  if char_length(v_contact) < 5 or char_length(v_contact) > 100 then raise exception '연락처는 5~100자로 입력해 주세요' using errcode = '22023'; end if;
  insert into public.reservation_contacts (reservation_id, user_id, contact) values (p_reservation_id, auth.uid(), v_contact)
  on conflict (reservation_id, user_id) do update set contact = excluded.contact, updated_at = now();
  perform private.notify(case when auth.uid() = r.customer_id then r.provider_id else r.customer_id end,
    'reservation.contact_shared', '상대방이 연락처를 남겼어요', '"' || left(r.product_title, 40) || '" 예약에서 확인하세요',
    case when auth.uid() = r.customer_id then '/provider/reservations' else '/me/reservations' end);
end;
$$;

-- 내 예약들의 연락처: 내 것은 항상, 상대방 것은 예약이 확정 상태일 때만
create function public.my_reservation_contacts()
returns table (reservation_id uuid, mine text, theirs text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         (select c.contact from public.reservation_contacts c where c.reservation_id = r.id and c.user_id = auth.uid()),
         case when r.status = 'accepted' then
           (select c.contact from public.reservation_contacts c where c.reservation_id = r.id and c.user_id <> auth.uid()) end
    from public.product_reservations r
   where auth.uid() in (r.customer_id, r.provider_id) and r.status = 'accepted'
$$;

revoke all on function public.set_reservation_contact(uuid, text) from public, anon;
grant execute on function public.set_reservation_contact(uuid, text) to authenticated;
revoke all on function public.my_reservation_contacts() from public, anon;
grant execute on function public.my_reservation_contacts() to authenticated;
