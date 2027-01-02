import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { BackLink } from "@/components/layout/back-link";
import { Facts } from "@/components/shell/facts";
import { Go } from "@/components/ui/go";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { ACTOR_LABEL, CONSISTENCY_LABEL, RESERVATION_TONE, getReservationForAdmin, getStatusHistory, listConsistencyIssues, listQuotesForAdmin } from "@/lib/products/disputes";
import { reservationLabel } from "@/lib/products/reservations";
import { kstToday } from "@/lib/products/schedule";

import { adminCancelAction } from "../actions";

export const metadata: Metadata = { title: "예약 상세" };
export const instant = false;

export default async function AdminReservationPage({ params }: PageProps<"/admin/reservations/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/reservations/${id}`);
  const [r, quotes, issues, history] = await Promise.all([getReservationForAdmin(id), listQuotesForAdmin(), listConsistencyIssues(), getStatusHistory(id)]);
  if (!r) notFound();
  const quote = quotes.get(r.reservation_id);
  return (
    <div className="max-w-3xl" data-testid="admin-reservation-detail" data-status={r.status}>
      <BackLink href="/admin/reservations" label="예약 조회" />
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1>{r.product_title}</h1>
        <StatusPill tone={RESERVATION_TONE[r.status]}>{reservationLabel(r)}</StatusPill>
        {r.open_disputes > 0 && <StatusPill tone="warn">신고 {r.open_disputes}건</StatusPill>}
      </div>
      {issues.filter((i) => i.reservation_id === r.reservation_id).map((i) => <p key={i.kind} className="mt-3 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground">{CONSISTENCY_LABEL[i.kind]}</p>)}
      <Facts items={[["행사일", formatDate(r.event_day)], ["고객", r.customer_nickname], ["메이트", r.provider_name], ["요청한 때", formatDateTime(r.requested_at)], ["답변한 때", r.responded_at && formatDateTime(r.responded_at)],
        ["최종 금액", quote && <span data-testid="admin-reservation-quote">{formatPrice(quote.amount)} ({quote.status === "accepted" ? "합의됨" : quote.status === "rejected" ? "고객이 동의하지 않음" : quote.status === "withdrawn" ? "메이트가 거둠" : "고객 확인 전"})</span>],
        ["끝낸 쪽", r.ended_by && <span data-testid="admin-ended-by">{ACTOR_LABEL[r.ended_by]}{r.end_note ? ` — ${r.end_note}` : ""}</span>]]} />
      {history.length > 0 && (
        <section className="mt-6" data-testid="admin-reservation-history">
          <h2 className="mb-2 font-semibold">진행 기록</h2>
          <ol className="line-list">{history.map((h, i) => <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 text-sm"><span>{h.from_status === h.to_status ? (h.event_day !== history[i - 1]?.event_day ? `날짜 변경: ${formatDate(h.event_day)}` : "금액 확정") : reservationLabel({ status: h.to_status, price_agreed: h.price_agreed })}</span><span className="text-muted-foreground">{ACTOR_LABEL[h.actor]}, {formatDateTime(h.created_at)}</span></li>)}</ol>
        </section>
      )}
      {(r.status === "accepted" || r.status === "awaiting_payment") && r.event_day >= kstToday() && (
        <details className="pane mt-4 px-5" data-testid="admin-reservation-cancel">
          <summary className="row text-destructive">운영팀이 예약 취소하기<Go /></summary>
          <p className="mb-3 text-sm">고객과 메이트에게 사유가 보이고 알림이 갑니다. 환불과 정산은 하지 않습니다.</p>
          <ActionForm action={adminCancelAction} hidden={{ id: r.reservation_id }} label="운영 취소" variant="danger" className="pb-5"
            confirmText={`${r.product_title} (${formatDate(r.event_day)}) 예약을 정말 취소할까요? 고객과 메이트에게 알림이 갑니다.`} note={{ name: "reason", placeholder: "취소 사유 (필수, 양쪽에 보입니다)" }} done="예약을 취소했습니다" testId="admin-cancel-form" />
        </details>
      )}
    </div>
  );
}
