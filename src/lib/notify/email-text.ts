/**
 * 알림 메일의 문구. 종류마다 정해 둔 문장만 쓴다.
 * 이름, 연락처, 금액, 요청 내용, 거절·취소 사유, 대화 내용은 메일에 넣지 않는다 (자세한 내용은 로그인해서 본다).
 */
const TEXT: [prefix: string, subject: string, body: string][] = [
  ["reservation.requested", "새 예약 요청이 도착했습니다", "수락하거나 거절해 주세요. 답이 늦으면 요청이 자동으로 마감됩니다. 예약 화면을 확인해 주세요."],
  ["reservation.accepted", "예약이 확정되었습니다", "예약 내용을 확인해 주세요."],
  ["reservation.awaiting_payment", "메이트가 예약을 수락했습니다", "기한 안에 결제하면 예약이 확정됩니다."],
  ["reservation.declined", "예약 요청이 거절되었습니다", "같은 날짜에 예약할 수 있는 다른 메이트를 찾아볼 수 있습니다."],
  ["reservation.expired", "예약 요청이 마감되었습니다", "메이트의 답이 없어 자동으로 마감되었습니다. 다른 메이트를 찾아볼 수 있습니다."],
  ["reservation.answer_missed", "답변 기한이 지나 요청이 마감되었습니다", "받을 수 없는 날은 일정에서 미리 닫아 주세요."],
  ["reservation.payment_expired", "결제 기한이 지났습니다", "기한 안에 결제되지 않아 예약이 취소되었습니다."],
  ["reservation.price_expired", "금액 확인 기한이 지났습니다", "기한 안에 금액이 정해지지 않아 예약이 취소되었습니다."],
  ["reservation.info_changed", "고객이 행사 시간이나 장소를 고쳤습니다", "예약 화면에서 바뀐 내용을 확인해 주세요."],
  ["reservation.change_requested", "예약 변경 요청이 도착했습니다", "날짜 변경 요청입니다. 내용을 확인하고 답해 주세요."],
  ["reservation.change_approved", "변경 요청이 승인되었습니다", "바뀐 예약 내용을 확인해 주세요."],
  ["reservation.change_rejected", "변경 요청이 거절되었습니다", "예약은 바뀌지 않았습니다. 내용을 확인해 주세요."],
  ["reservation.mate_leaving", "예약한 메이트가 활동을 마칠 예정입니다", "예약이 아직 취소된 것은 아닙니다. 예약 화면에서 날짜를 확인하고 다른 메이트를 찾아볼 수 있습니다."],
  ["reservation.mate_staying", "예약한 메이트가 활동을 계속합니다", "예약이 그대로 유지됩니다."],
  ["reservation.reminder", "예약한 행사가 다가옵니다", "행사 날짜와 준비할 내용을 확인해 주세요."],
  ["reservation.provider_suspended", "예약한 메이트의 활동이 중지되었습니다", "예약 상태를 확인해 주세요."],
  ["reservation.", "예약이 취소되었습니다", "취소된 예약을 확인해 주세요."],
  ["quote.proposed", "최종 금액을 확인해 주세요", "기한 안에 동의하면 예약이 진행됩니다. 예약 화면에서 금액과 기한을 확인해 주세요."],
  ["quote.", "금액 제안에 새 소식이 있습니다", "제안 내용을 확인해 주세요."],
  ["payment.", "결제 내역에 새 소식이 있습니다", "결제 내역을 확인해 주세요."],
  ["dispute.opened", "예약에 대한 신고가 접수되었습니다", "내용을 확인하고 의견을 남길 수 있습니다."],
  ["dispute.statement", "신고에 상대방 의견이 등록되었습니다", "신고 내역에서 확인할 수 있습니다."],
  ["dispute.", "신고 처리가 끝났습니다", "처리 결과를 확인해 주세요."],
  ["admin.dispute_opened", "새 예약 분쟁이 접수되었습니다", "운영 화면에서 확인해 주세요."],
  ["admin.dispute_statement", "분쟁에 상대방 의견이 등록되었습니다", "운영 화면에서 확인해 주세요."],
  ["product.approved", "상품이 승인되었습니다", "이제 고객에게 상품이 보입니다."],
  ["product.suspended", "상품 판매가 중지되었습니다", "사유를 확인해 주세요."],
  ["product.", "상품 심사 결과가 나왔습니다", "운영팀의 의견을 확인하고 고쳐 주세요."],
  ["provider.approved", "입점이 승인되었습니다", "이제 상품을 등록할 수 있습니다."],
  ["provider.", "입점 심사에 새 소식이 있습니다", "운영팀의 의견을 확인해 주세요."],
  ["inquiry.asked", "새 상품 문의가 도착했습니다", "문의를 확인하고 답해 주세요."],
  ["inquiry.answered", "상품 문의에 답변이 도착했습니다", "답변을 확인해 주세요."],
  ["inquiry.closed", "상품 문의가 답변 없이 닫혔습니다", "이유를 확인하고 다른 메이트에게 물어볼 수 있습니다."],
  ["inquiry.", "상품 문의에 새 소식이 있습니다", "문의 내용을 확인해 주세요."],
  ["support_reply", "문의하신 내용에 답변이 도착했습니다", "고객센터 답변을 확인해 주세요."],
  ["chat.message", "읽지 않은 메시지가 있습니다", "대화에서 확인해 주세요."],
  ["event_plan.", "행사 구성에 새 소식이 있습니다", "참여 가능 여부 문의나 답변을 확인해 주세요."],
];

export function emailText(kind: string): { subject: string; body: string } {
  const [, subject, body] = TEXT.find(([p]) => kind === p || (p.endsWith(".") && kind.startsWith(p))) ?? ["", "새 알림이 있습니다", "알림을 확인해 주세요."];
  return { subject, body };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** 완성된 메일. 링크는 우리 사이트 안 주소만 쓴다 */
export function composeEmail(kind: string, link: string | null, site: string, service: string) {
  const { subject, body } = emailText(kind);
  const path = link && /^\/(?![/\\])/.test(link) ? link : "/me/notifications";
  const url = site.replace(/\/$/, "") + path;
  const why = `${service} 회원의 거래와 이용에 필요한 안내입니다. 이 메일에는 답장할 수 없습니다.`;
  return {
    subject: `[${service}] ${subject}`,
    text: `${subject}\n\n${body}\n\n확인하기: ${url}\n\n${why}`,
    html: `<div style="max-width:520px;margin:0 auto;padding:32px 20px;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#241a20;line-height:1.6"><p style="margin:0 0 24px;font-size:15px;font-weight:600;color:#9b2c5e">${esc(service)}</p><h1 style="margin:0;font-size:22px;line-height:1.4">${esc(subject)}</h1><p style="margin:12px 0 28px;font-size:16px">${esc(body)}</p><a href="${esc(url)}" style="display:inline-block;padding:14px 28px;border-radius:12px;background:#9b2c5e;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">확인하기</a><p style="margin:36px 0 0;font-size:13px;color:#5a4d54">${esc(why)}</p></div>`,
  };
}
