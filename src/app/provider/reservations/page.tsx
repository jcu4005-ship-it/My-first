import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
import { RESERVATION_STATUS_LABEL, getProviderReservations } from "@/lib/products/reservations";

import { respondReservationAction } from "./actions";

export const metadata: Metadata = { title: "받은 예약 요청" };
export const instant = false;

const TONE = { requested: "accent", accepted: "ok", declined: "muted", cancelled: "muted" } as const;

export default async function ProviderReservationsPage() {
  await requireActiveMember("/provider/reservations");
  const items = await getProviderReservations();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-reservations-page">
        <Link href="/provider" className="text-sm text-muted-foreground">← 전문가 홈</Link>
        <Link href="/me/disputes" className="ml-4 text-sm text-muted-foreground underline underline-offset-4">신고 내역</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">받은 예약 요청</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          수락하면 그 날짜는 닫히고, 같은 날의 다른 요청은 자동으로 거절돼요. 확정된 예약의 취소는 정책이 정해지면 열려요. 결제는 아직 없어요.
        </p>
        {items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="provider-reservations-empty">
            <p className="font-semibold">아직 받은 요청이 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">공개 중인 상품에 예약 가능한 날짜를 열어 두면 고객이 요청할 수 있어요.</p>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-3">
            {items.map((r) => (
              <li key={r.id} className="border p-4" data-testid="provider-reservation" data-status={r.status} data-title={r.product_title}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{r.product_title}</span>
                  <StatusPill tone={TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
                </div>
                <p className="mt-2 text-sm">행사일 {formatDate(r.event_day)}{r.is_past ? " (지난 날짜)" : ""} · 요청 고객 {r.customer_nickname}</p>
                {r.selected_options.length > 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">옵션: {r.selected_options.map((o) => `${o.name}${o.extra_price > 0 ? ` (+${formatPrice(o.extra_price)})` : ""}`).join(", ")}</p>
                )}
                {r.customer_note && <p className="mt-2 whitespace-pre-line text-sm" data-testid="provider-reservation-note">고객 요청: {r.customer_note}</p>}
                {r.provider_note && <p className="mt-2 text-sm text-muted-foreground">내 메모: {r.provider_note}</p>}
                {r.status === "accepted" && <Link href={`/me/disputes/new?reservation=${r.id}`} className="mt-3 inline-block text-sm text-muted-foreground underline underline-offset-4" data-testid="dispute-link">문제 신고</Link>}
                {r.status === "requested" && (
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start">
                    {!r.is_past && (
                      <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "accept" }} label="수락" variant="default" testId="reservation-accept-form" />
                    )}
                    <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "decline" }} label="거절" note={{ name: "note", placeholder: "거절 사유 (선택)" }} testId="reservation-decline-form" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
