-- 분쟁이 접수된 예약의 대화만, 사유를 적고, 기록을 남기며 관리자가 열람한다 (D-074)
-- 법률 검토와 개인정보 안내가 끝날 때까지 꺼 둔다. 켜는 화면이나 함수는 일부러 만들지 않았다 (승인된 마이그레이션으로만 켠다)
alter table public.app_settings add column dispute_chat_enabled boolean not null default false;

-- 대화에 적힌 전화번호와 이메일을 가린다
create function private.mask_contacts(p_text text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(p_text, '(\+?82[-. ]?|0)1[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}', '[전화번호 가림]', 'g'),
                        '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[이메일 가림]', 'g')
$$;
revoke all on function private.mask_contacts(text) from public, anon, authenticated;

create function public.admin_open_dispute_chat(p_dispute_id uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  d public.product_disputes;
  r public.product_reservations;
  v_total integer;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if not coalesce((select dispute_chat_enabled from public.app_settings where id), false) then
    raise exception '대화 열람은 법률 검토가 끝날 때까지 꺼져 있습니다' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 5 and 200 then raise exception '열람 사유를 5자 이상 200자 이하로 적어 주세요' using errcode = '22023'; end if;
  select * into d from public.product_disputes where id = p_dispute_id for share;
  if not found then raise exception '신고를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if d.status not in ('open', 'in_review') then raise exception '처리가 끝난 분쟁의 대화는 열 수 없습니다' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = d.reservation_id;
  if auth.uid() in (r.customer_id, r.provider_id) then raise exception 'forbidden: 본인이 당사자인 분쟁은 다른 관리자가 확인해야 합니다' using errcode = '42501'; end if;
  select count(*) into v_total from public.reservation_messages where reservation_id = r.id;
  -- 기록이 먼저다. 기록하지 못하면 대화도 보여 주지 않는다 (같은 처리 안에서 함께 취소된다)
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason)
  values (auth.uid(), 'admin', 'dispute.chat_view', 'product_dispute', d.id, jsonb_build_object('reservation_id', r.id, 'messages', v_total), v_reason);
  return jsonb_build_object('total', v_total, 'messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'from', case when m.sender_id = r.customer_id then 'customer' else 'provider' end, 'body', private.mask_contacts(m.body), 'at', m.created_at) order by m.id)
      from (select * from public.reservation_messages where reservation_id = r.id order by id desc limit 500) m), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_open_dispute_chat(uuid, text) from public, anon;
grant execute on function public.admin_open_dispute_chat(uuid, text) to authenticated;
