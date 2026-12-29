-- 예약 대화: 예약 요청이 있는 고객과 전문가만 그 예약 안에서 대화한다
create table public.reservation_messages (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references public.product_reservations (id) on delete restrict,
  sender_id uuid not null references public.profiles (id) on delete restrict,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index reservation_messages_reservation_idx on public.reservation_messages (reservation_id, id);
alter table public.reservation_messages enable row level security;
revoke all on public.reservation_messages from public, anon, authenticated;
create trigger reservation_messages_no_update before update on public.reservation_messages for each row execute function private.block_mutation();
create trigger reservation_messages_no_delete before delete on public.reservation_messages for each row execute function private.block_mutation();

create function public.reservation_chat(p_reservation_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('reservation_id', r.id, 'product_title', r.product_title, 'event_day', r.event_day, 'status', r.status,
      'i_am', case when r.customer_id = auth.uid() then 'customer' else 'provider' end,
      'other_name', case when r.customer_id = auth.uid() then pp.display_name else c.nickname end,
      'can_send', r.status in ('requested', 'accepted'),
      'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender_id = auth.uid(), 'body', m.body, 'at', m.created_at) order by m.id)
                              from (select * from public.reservation_messages where reservation_id = r.id order by id desc limit 200) m), '[]'::jsonb))
    from public.product_reservations r join public.profiles c on c.id = r.customer_id join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.id = p_reservation_id and auth.uid() in (r.customer_id, r.provider_id)
$$;

create function public.send_reservation_message(p_reservation_id uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_other uuid;
  v_link text := '/chat/' || p_reservation_id::text;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then raise exception '이용할 수 없는 계정이에요' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and v_user in (customer_id, provider_id);
  if not found then raise exception '대화를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status not in ('requested', 'accepted') then raise exception '끝난 예약에는 메시지를 보낼 수 없어요' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 1000 then raise exception '메시지는 1~1000자로 적어 주세요' using errcode = '22023'; end if;
  if (select count(*) from public.reservation_messages where sender_id = v_user and created_at > now() - interval '1 minute') >= 20 then
    raise exception '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요' using errcode = '54000';
  end if;
  insert into public.reservation_messages (reservation_id, sender_id, body) values (r.id, v_user, v_body);
  v_other := case when v_user = r.customer_id then r.provider_id else r.customer_id end;
  if not exists (select 1 from public.notifications where user_id = v_other and kind = 'chat.message' and link = v_link and read_at is null) then
    perform private.notify(v_other, 'chat.message', '새 메시지가 왔어요', '"' || left(r.product_title, 40) || '"', v_link);
  end if;
end;
$$;
revoke all on function public.reservation_chat(uuid) from public, anon, authenticated;
grant execute on function public.reservation_chat(uuid) to authenticated;
revoke all on function public.send_reservation_message(uuid, text) from public, anon, authenticated;
grant execute on function public.send_reservation_message(uuid, text) to authenticated;
