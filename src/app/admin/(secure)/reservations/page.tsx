import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { CONSISTENCY_LABEL, listConsistencyIssues, listQuotesForAdmin, listReservationsForAdmin } from "@/lib/products/disputes";
import { kstToday } from "@/lib/products/schedule";
import { RESERVATION_STATUS_LABEL } from "@/lib/products/reservations";
import { cn } from "@/lib/utils";

import { adminCancelAction } from "./actions";

export const metadata: Metadata = { title: "예약 조회" };
export const instant = false;

const TABS = [
  { key: "", label: "전체" },
  { key: "requested", label: "응답 대기" },
  { key: "accepted", label: "확정" },
  { key: "declined", label: "거절" },
  { key: "cancelled", label: "취소" },
] as const;
const TONE = { requested: "accent", accepted: "ok", declined: "muted", cancelled: "muted" } as const;

export default async function AdminReservationsPage({ searchParams }: PageProps<"/admin/reservations">) {
  await requireAdmin("/admin/reservations");
  const sp = (await searchParams) as { status?: string };
  const today = kstToday();
  const status = TABS.find((t) => t.key === sp.status)?.key ?? "";
  const [rows, quotes, issues] = await Promise.all([listReservationsForAdmin(status || undefined), listQuotesForAdmin(), listConsistencyIssues()]);
  return (
    <div data-testid="admin-reservations">
      <h1 className="mb-6 font-display text-3xl font-bold">예약 조회</h1>
      <p className="mb-6 text-sm text-muted-foreground">예약의 수락·거절은 메이트가, 분쟁 처리는 예약 분쟁 화면에서 해요. 확정된 예약은 사유를 적어 운영팀이 취소할 수 있어요(환불·정산은 없어요).</p>
      {issues.length > 0 && (
        <section className="mb-6 border border-destructive p-3 text-sm" data-testid="consistency-issues">
          <h2 className="font-semibold">상태 점검: 확인이 필요한 예약 {issues.length}건</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {issues.map((i) => <li key={`${i.kind}-${i.reservation_id}`}>{CONSISTENCY_LABEL[i.kind]} · {i.product_title} · {formatDate(i.event_day)}</li>)}
          </ul>
        </section>
      )}
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="예약 상태">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key ? `/admin/reservations?status=${t.key}` : "/admin/reservations"} aria-current={status === t.key ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center border px-3 text-sm", status === t.key ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>{t.label}</Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="admin-reservations-empty">예약이 없어요.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.reservation_id} className="border p-3 text-sm" data-testid="admin-reservation" data-status={r.status} data-title={r.product_title}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{r.product_title}</span>
                <span className="flex items-center gap-2">
                  {r.open_disputes > 0 && <StatusPill tone="warn">신고 {r.open_disputes}건</StatusPill>}
                  <StatusPill tone={TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">행사일 {formatDate(r.event_day)} · 고객 {r.customer_nickname} · 메이트 {r.provider_name} · 요청 {formatDateTime(r.requested_at)}</p>
              {quotes.get(r.reservation_id) && <p className="mt-1 text-xs" data-testid="admin-reservation-quote">최종 금액 {formatPrice(quotes.get(r.reservation_id)!.amount)} · {quotes.get(r.reservation_id)!.status === "accepted" ? "합의됨" : quotes.get(r.reservation_id)!.status === "proposed" ? "응답 대기" : "거절됨"}</p>}
              {r.status === "accepted" && r.event_day >= today && (
                <ActionForm action={adminCancelAction} hidden={{ id: r.reservation_id }} label="운영 취소" confirmText="확정된 예약을 취소할까요? 고객과 메이트에게 알림이 가요." note={{ name: "reason", placeholder: "취소 사유 (필수, 양쪽에 보여요)" }} testId="admin-cancel-form" className="mt-2" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
