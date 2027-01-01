import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { BackLink } from "@/components/layout/back-link";
import { Facts } from "@/components/shell/facts";
import { Go } from "@/components/ui/go";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { CONSISTENCY_LABEL, RESERVATION_TONE, getReservationForAdmin, listConsistencyIssues, listQuotesForAdmin } from "@/lib/products/disputes";
import { RESERVATION_STATUS_LABEL } from "@/lib/products/reservations";
import { kstToday } from "@/lib/products/schedule";

import { adminCancelAction } from "../actions";

export const metadata: Metadata = { title: "예약 상세" };
export const instant = false;

export default async function AdminReservationPage({ params }: PageProps<"/admin/reservations/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/reservations/${id}`);
  const [r, quotes, issues] = await Promise.all([getReservationForAdmin(id), listQuotesForAdmin(), listConsistencyIssues()]);
  if (!r) notFound();
  const quote = quotes.get(r.reservation_id);
  return (
    <div className="max-w-3xl" data-testid="admin-reservation-detail" data-status={r.status}>
      <BackLink href="/admin/reservations" label="예약 조회" />
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1>{r.product_title}</h1>
        <StatusPill tone={RESERVATION_TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
        {r.open_disputes > 0 && <StatusPill tone="warn">신고 {r.open_disputes}건</StatusPill>}
      </div>
      {issues.filter((i) => i.reservation_id === r.reservation_id).map((i) => <p key={i.kind} className="mt-3 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground">{CONSISTENCY_LABEL[i.kind]}</p>)}
      <Facts items={[["행사일", formatDate(r.event_day)], ["고객", r.customer_nickname], ["메이트", r.provider_name], ["요청한 때", formatDateTime(r.requested_at)], ["답변한 때", r.responded_at && formatDateTime(r.responded_at)],
        ["최종 금액", quote && <span data-testid="admin-reservation-quote">{formatPrice(quote.amount)} ({quote.status === "accepted" ? "합의됨" : quote.status === "declined" ? "다시 의논" : "고객 확인 전"})</span>]]} />
      {(r.status === "accepted" || r.status === "awaiting_payment") && r.event_day >= kstToday() && (
        <details className="pane mt-4 px-5" data-testid="admin-reservation-cancel">
          <summary className="row text-destructive">운영팀이 예약 취소하기<Go /></summary>
          <p className="mb-3 text-sm">고객과 메이트에게 사유가 보이고 알림이 갑니다. 환불과 정산은 하지 않습니다.</p>
          <ActionForm action={adminCancelAction} hidden={{ id: r.reservation_id }} label="운영 취소" variant="danger" className="pb-5"
            confirmText={`${r.product_title} (${formatDate(r.event_day)}) 예약을 정말 취소할까요? 고객과 메이트에게 알림이 가요.`} note={{ name: "reason", placeholder: "취소 사유 (필수, 양쪽에 보여요)" }} done="예약을 취소했어요" testId="admin-cancel-form" />
        </details>
      )}
    </div>
  );
}
