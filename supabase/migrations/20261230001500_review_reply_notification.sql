-- 사업자가 후기에 답글을 달면 작성한 고객에게 알림 (알림 누락 보완, 신규 트리거 함수만 추가)
create function private.notify_customer_on_review_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.provider_reply is not null and old.provider_reply is null then
    perform private.notify(new.customer_id, 'review.replied', '내 후기에 사업자가 답글을 남겼어요', left(new.provider_reply, 100), '/me/reservations');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_customer_on_review_reply() from public, anon, authenticated;
create trigger product_reviews_notify_reply after update of provider_reply on public.product_reviews
  for each row execute function private.notify_customer_on_review_reply();
