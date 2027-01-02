-- 시험용 DB 전용 설정 (운영 DB에는 실행하지 않음)
-- 가입은 열고, 결제·메일·분쟁 대화는 운영과 똑같이 모두 끈다
update public.app_settings set invite_only = false, paid_bookings_enabled = false, test_payments_enabled = false, email_notifications_enabled = false, dispute_chat_enabled = false, answer_deadline_enabled = false where id;
