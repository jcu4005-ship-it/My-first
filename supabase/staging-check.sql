-- 시험용 DB가 파일과 같은 구조로 보호되는지 확인 (읽기만. 하나라도 어긋나면 오류로 멈춤)
do $$
declare v_bad text;
begin
  select string_agg(c.relname, ', ') into v_bad from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity;
  if v_bad is not null then raise exception '접근 규칙이 꺼진 표: %', v_bad; end if;
  select string_agg(t, ', ') into v_bad from unnest(array['provider_business', 'reservation_contacts', 'product_inquiries', 'notification_emails', 'email_blocks', 'audit_logs']) t
    where has_table_privilege('anon', 'public.' || t, 'insert, update, delete') or has_table_privilege('authenticated', 'public.' || t, 'insert, update, delete');
  if v_bad is not null then raise exception '회원이 직접 고칠 수 있는 표: %', v_bad; end if;
  if exists (select 1 from public.app_settings where paid_bookings_enabled or test_payments_enabled or email_notifications_enabled or dispute_chat_enabled or answer_deadline_enabled) then
    raise exception '결제·메일·분쟁 대화 스위치가 켜져 있습니다';
  end if;
end $$;
