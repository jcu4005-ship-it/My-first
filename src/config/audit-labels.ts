/** 감사 기록의 처리 이름을 우리말로. 표에 없는 것은 원래 이름을 그대로 보여 준다 */
const LABEL: Record<string, string> = {
  "role.grant": "역할 부여", "role.revoke": "역할 회수", "member.list": "회원 목록 조회", "member.status": "회원 상태 변경", "member.withdraw": "회원 탈퇴", "member.withdraw_request": "메이트 탈퇴 신청", "member.withdraw_undo": "탈퇴 신청 취소",
  "pii.reveal": "개인정보 원문 열람", "pii.view_document": "사업자 서류 열람", "pii.purge": "개인정보 삭제",
  "category.save": "카테고리 저장", "category.event_services": "행사별 직군 변경", "settings.update": "운영 설정 변경", "settings.email": "이메일 알림 켜기·끄기", "settings.answer_deadline": "48시간 답변 기한 켜기·끄기", "platform_fee.set": "수수료율 변경",
  "invite.create": "초대 코드 만들기", "invite.activate": "초대 코드 켜기", "invite.deactivate": "초대 코드 끄기",
  "provider_application.submit": "입점 신청", "provider_application.start_review": "입점 심사 시작", "provider_application.approve": "입점 승인", "provider_application.reject": "입점 반려", "provider_application.request_revision": "입점 수정 요청", "provider_application.business_check": "사업자 확인", "provider_application.business_change": "사업자 정보 변경 신청",
  "provider.categories": "메이트 직군 변경", "provider.event_types": "메이트 활동 행사 변경", "provider.verification": "메이트 검증 수준 변경", "provider.booking_capacity": "하루 예약 수 변경", "provider.deactivate": "메이트 활동 중지", "provider.reactivate": "메이트 활동 재개",
  "product.create": "상품 등록", "product.archive": "상품 보관", "product.unarchive": "상품 보관 풀기", "product.availability": "상품 날짜 변경", "product.suspend": "상품 판매 중지", "product.unsuspend": "상품 판매 중지 풀기",
  "product_version.submit": "상품 심사 요청", "product_version.withdraw": "상품 심사 요청 취소", "product_version.start_revision": "상품 수정 시작", "product_version.approve": "상품 승인", "product_version.reject": "상품 반려", "product_version.request_revision": "상품 수정 요청",
  "product_review.hide": "후기 숨기기", "product_review.unhide": "후기 숨김 풀기", "event_plan.save": "행사 구성 저장", "order.request": "묶음 예약 요청",
  "reservation.request": "예약 요청", "reservation.customer_cancel": "고객 예약 취소", "quote.accept": "금액 동의", "quote.reject": "금액 동의하지 않음", "reservation.cancel": "예약 요청 취소", "reservation.accept": "예약 수락", "reservation.decline": "예약 거절", "reservation.admin_cancel": "운영팀 예약 취소", "reservation.provider_cancel": "메이트 예약 취소", "reservation.change_request": "예약 변경 요청",
  "quote.propose": "금액 제안", "payment.test_approve": "테스트 결제 승인", "payment.test_refund": "테스트 환불", "dispute.open": "예약 신고", "dispute.chat_view": "분쟁 대화 열람", "reservation.auto_decline": "대기 요청 자동 거절", "reservation.expire": "답변 없는 요청 마감",
  "inquiry.report_handle": "문의 신고 확인", "support.reply": "문의 답변", "support.status": "문의 상태 변경", "team.invite": "팀 초대", "team.respond": "팀 초대 답변", "team.remove": "팀에서 빼기", "system.legacy_removed": "예전 기능 정리",
};
export const auditLabel = (action: string) => LABEL[action] ?? action;
const ACTOR: Record<string, string> = { member: "회원", admin: "관리자", system: "시스템", bootstrap: "최초 설정" };
export const actorLabel = (kind: string) => ACTOR[kind] ?? kind;
