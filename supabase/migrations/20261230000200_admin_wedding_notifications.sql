-- 운영팀 알림: 상품 심사 요청·예약 분쟁 접수 시 활성 관리자에게 알림 (신규 함수·트리거만 추가)
create function private.notify_admins(p_kind text, p_title text, p_body text, p_link text)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.notify(r.user_id, p_kind, p_title, p_body, p_link)
    from public.user_roles r
    join public.profiles p on p.id = r.user_id
   where r.role = 'admin' and p.status = 'active'
$$;
revoke all on function private.notify_admins(text, text, text, text) from public, anon, authenticated;

create function private.notify_admins_product_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    perform private.notify_admins('admin.product_submitted', '상품 심사 요청이 들어왔어요', left(new.title, 60), '/admin/products');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_admins_product_submitted() from public, anon, authenticated;
create trigger product_versions_notify_admins after update of status on public.product_versions
  for each row execute function private.notify_admins_product_submitted();

create function private.notify_admins_dispute_opened()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify_admins('admin.dispute_opened', '예약 분쟁 신고가 접수되었어요', '운영 화면에서 확인해 주세요', '/admin/disputes');
  return new;
end;
$$;
revoke all on function private.notify_admins_dispute_opened() from public, anon, authenticated;
create trigger product_disputes_notify_admins after insert on public.product_disputes
  for each row execute function private.notify_admins_dispute_opened();
