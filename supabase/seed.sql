-- 로컬·CI·스테이징 시험용 서비스 설정: 초대제 끔, 유료 신청 허용 (운영 기본값은 초대제 끔·유료 막음)
-- 예전 라운디 샘플 프로그램·메이트는 사업 전환으로 없앴어요. 웨딩 샘플은 시험 코드가 직접 만듭니다.
update public.app_settings set invite_only = false, paid_bookings_enabled = true where id;
update public.app_settings set test_payments_enabled = true where id; -- 테스트 결제는 로컬·CI에서만 켠다
update public.app_settings set answer_deadline_enabled = true where id; -- 48시간 답변 기한도 로컬·CI에서만 켠 채로 시작한다
