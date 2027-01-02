import { formatDateTime, formatPrice } from "@/lib/format";
import { PAYMENT_STATUS_LABEL, type ReservationPayment } from "@/lib/products/reservations";

/** 예약의 결제·환불 상태 한 줄. 결제가 없는 예약은 부모가 표시하지 않는다 */
export function PaymentLine({ payment }: { payment?: ReservationPayment }) {
  if (!payment || payment.payment_status === "unpaid") return null;
  return (
    <p className="mt-2 text-sm" data-testid="payment-line" data-status={payment.payment_status}>
      {PAYMENT_STATUS_LABEL[payment.payment_status]} · {formatPrice(payment.paid_amount ?? 0)}
      {payment.paid_at ? ` · ${formatDateTime(payment.paid_at)}` : ""}
      {payment.payment_status === "refunded" ? ` · 환불 ${(payment.refunded_amount ?? 0).toLocaleString("ko-KR")}원` : ""}
      {payment.payment_status === "refund_required" ? " · 운영팀이 취소 정책을 확인하고 있습니다" : ""}
    </p>
  );
}
