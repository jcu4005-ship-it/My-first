import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { PaymentLine } from "@/components/payment-line";
import { ContactBlock } from "@/components/contact-block";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
import { kstToday } from "@/lib/products/schedule";
import { CHANGE_KIND_LABEL, CHANGE_STATUS_LABEL, ORDER_STATUS_LABEL, RESERVATION_STATUS_LABEL, getMyChanges, getMyContacts, getMyOrders, getMyQuotes, QUOTE_STATUS_LABEL, getMyReservations, getMyReviewable, getMyPayments, testPaymentsEnabled, type ReservationPayment } from "@/lib/products/reservations";

import { cancelReservationAction, respondQuoteAction, withdrawChangeAction } from "./actions";

export const metadata: Metadata = { title: "내 예약" };
export const instant = false;

const TONE = { requested: "accent", accepted: "ok", declined: "muted", cancelled: "muted" } as const;

const linkClass = "inline-flex min-h-9 items-center text-sm underline underline-offset-4";

/** 결제하기·대화하기 (응답 대기·확정된 예약에서만) */
function PayAndChat({ id, status, payment, payNow, past }: { id: string; status: string; payment?: ReservationPayment; payNow: boolean; past: boolean }) {
  if (status !== "requested" && status !== "accepted") return null;
  return (
    <>
      {payNow && !past && payment?.payment_status === "unpaid" && <Link href={`/me/reservations/${id}/pay`} className={`${linkClass} font-semibold text-[#1c1512]`} data-testid="pay-link">결제하기</Link>}
      <Link href={`/chat/${id}`} className={linkClass} data-testid="chat-link">대화하기</Link>
    </>
  );
}

function ChangeBlock({ reservationId, change, past }: { reservationId: string; change?: { request_id: string; kind: "cancel" | "reschedule"; new_day: string | null; status: keyof typeof CHANGE_STATUS_LABEL; response_note: string | null }; past: boolean }) {
  return (
    <div className="mt-3" data-testid="change-block">
      {change && (
        <p className="text-sm" data-testid="change-status" data-status={change.status}>
          {CHANGE_KIND_LABEL[change.kind]}{change.new_day ? ` (${formatDate(change.new_day)}로)` : ""}: {CHANGE_STATUS_LABEL[change.status]}
          {change.response_note ? ` — ${change.response_note}` : ""}
        </p>
      )}
      {change?.status === "pending" && <ActionForm action={withdrawChangeAction} hidden={{ id: change.request_id }} label="요청 철회" testId="change-withdraw-form" className="mt-2" />}
      {change?.status !== "pending" && !past && <Link href={`/me/reservations/${reservationId}/change`} className="inline-block text-sm font-semibold underline underline-offset-4" data-testid="change-link">취소·변경 요청</Link>}
    </div>
  );
}

export default async function MyReservationsPage({ searchParams }: PageProps<"/me/reservations">) {
  await requireActiveMember("/me/reservations");
  const sp = await searchParams;
  const [all, orders, reviewable, changes, quotes, contacts, payments, payNow] = await Promise.all([getMyReservations(), getMyOrders(), getMyReviewable(), getMyChanges(), getMyQuotes(), getMyContacts(), getMyPayments(), testPaymentsEnabled()]);
  const quoteOf = new Map([...quotes].reverse().map((q) => [q.reservation_id, q])); // 예약별 최근 제안(합의된 것이 우선 보이도록 최신순 첫 값)
  const latestChange = new Map<string, (typeof changes)[number]>();
  for (const c of [...changes].reverse()) latestChange.set(c.reservation_id, c); // 예약별 가장 최근 요청
  const today = kstToday();
  const canReview = new Set(reviewable.map((r) => r.reservation_id));
  const inOrder = new Set(orders.flatMap((o) => o.items.map((i) => i.reservation_id)));
  const items = all.filter((r) => !inOrder.has(r.id)); // 패키지 주문에 속한 요청은 아래 주문 묶음에서 보여 준다

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="my-reservations-page">
        <Link href="/me" className="text-sm text-muted-foreground">← 마이페이지</Link>
        <Link href="/me/disputes" className="ml-4 text-sm text-muted-foreground underline underline-offset-4" data-testid="my-disputes-link">신고 내역</Link>
        <h1 className="mt-4">내 예약</h1>
        {sp.requested === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="reservation-requested">
            예약을 요청했어요. 전문가가 수락하면 알림으로 알려 드려요. 아직 결제된 금액은 없어요.
          </p>
        )}
        {sp.paid === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="reservation-paid">테스트 결제를 마쳤고 예약이 확정됐어요. 실제 돈은 빠져나가지 않았어요.</p>
        )}
        {sp.reviewed === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="review-posted">후기를 등록했어요. 소중한 후기 감사합니다.</p>
        )}
        {sp.ordered === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="order-requested">
            전문가마다 예약을 따로 만들었어요. 아래에서 진행 상황을 확인해 주세요. 아직 결제된 금액은 없어요.
          </p>
        )}
        {orders.length > 0 && (
          <section className="mt-8" data-testid="my-orders">
            <h2 className="font-semibold">행사 구성으로 예약</h2>
            <ul className="mt-4 flex flex-col gap-4">
              {orders.map((o) => (
                <li key={o.order_id} className="rounded-2xl bg-white p-5" data-testid="my-order" data-status={o.status}>
                  <div className="flex items-start justify-between gap-2">
                    <DayMark day={o.event_day} />
                    <StatusPill tone={o.status === "confirmed" ? "ok" : o.status === "pending" ? "accent" : o.status === "partial" ? "warn" : "muted"}>{ORDER_STATUS_LABEL[o.status]}</StatusPill>
                  </div>
                  {o.status === "partial" && (
                    <p className="mt-2 bg-notice px-3 py-2 text-sm text-notice-foreground" data-testid="order-partial-notice">
                      일부 전문가가 거절했어요. 확정된 예약은 그대로 유지돼요. 빠진 분야는 행사 맞춤 구성에서 다시 골라 예약해 주세요.
                    </p>
                  )}
                  <ul className="mt-3 flex flex-col gap-2">
                    {o.items.map((i) => (
                      <li key={i.reservation_id} className="flex flex-wrap items-center justify-between gap-2 pt-4 text-sm" data-testid="my-order-item" data-status={i.status}>
                        <span><Link href={`/products/${i.product_slug}`} className="text-[16px] font-semibold tracking-[-0.03em] underline-offset-4 hover:underline">{i.product_title}</Link> <span className="block text-muted-foreground">{i.provider_name}</span></span>
                        <StatusPill tone={i.status === "accepted" ? "ok" : i.status === "requested" ? "accent" : "muted"}>{RESERVATION_STATUS_LABEL[i.status]}</StatusPill>
                        <span className="flex w-full flex-wrap gap-x-4"><PayAndChat id={i.reservation_id} status={i.status} payment={payments.get(i.reservation_id)} payNow={payNow} past={o.event_day < today} /></span>
                        <PaymentLine payment={payments.get(i.reservation_id)} />
                        {i.status === "accepted" && <Link href={`/me/reservations/${i.reservation_id}/change`} className="text-sm text-muted-foreground underline underline-offset-4" data-testid="change-link">취소·변경 요청</Link>}
                        {i.status === "accepted" && <Link href={`/me/disputes/new?reservation=${i.reservation_id}`} className="text-sm text-muted-foreground underline underline-offset-4" data-testid="dispute-link">문제 신고</Link>}
                        {canReview.has(i.reservation_id) && <Link href={`/me/reservations/${i.reservation_id}/review`} className="text-sm font-semibold underline underline-offset-4" data-testid="write-review-link">후기 쓰기</Link>}
                        {i.provider_note && <span className="w-full text-muted-foreground">전문가 메모: {i.provider_note}</span>}
                      </li>
                    ))}
                  </ul>
                  {o.note && <p className="mt-3 whitespace-pre-line text-sm">내 요청: {o.note}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {items.length === 0 && orders.length > 0 ? null : items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="my-reservations-empty">
            <p className="font-semibold">아직 예약 요청이 없어요</p>
            <Button asChild variant="outline" className="mt-4"><Link href="/products">행사 상품 보기</Link></Button>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-4" data-testid="my-reservation-list">
            {items.map((r) => (
              <li key={r.id} className="flex items-start gap-4 rounded-2xl bg-white p-4" data-testid="my-reservation" data-status={r.status} data-title={r.product_title}>
                <DayMark day={r.event_day} />
                <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/products/${r.product_slug}`} className="text-[17px] leading-snug font-semibold tracking-[-0.03em] break-keep underline-offset-4 hover:underline">{r.product_title}</Link>
                  <StatusPill tone={TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{r.provider_name}</p>
                {r.selected_options.length > 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">옵션: {r.selected_options.map((o) => o.name).join(", ")}</p>
                )}
                {payments.get(r.id)?.amount != null && <p className="mt-1 text-[15px] font-semibold" data-testid="my-reservation-amount">{formatPrice(payments.get(r.id)!.amount!)}</p>}
                <PaymentLine payment={payments.get(r.id)} />
                <div className="mt-2 flex flex-wrap gap-x-4"><PayAndChat id={r.id} status={r.status} payment={payments.get(r.id)} payNow={payNow} past={r.event_day < today} /></div>
                {r.customer_note && <p className="mt-2 whitespace-pre-line text-sm">내 요청: {r.customer_note}</p>}
                {r.provider_note && <p className="mt-2 whitespace-pre-line text-sm" data-testid="my-reservation-provider-note">전문가 메모: {r.provider_note}</p>}
                {r.status === "requested" && (
                  <ActionForm action={cancelReservationAction} hidden={{ id: r.id }} label="요청 취소" confirmText="요청을 취소할까요?" testId="reservation-cancel-form" className="mt-3" />
                )}
                {canReview.has(r.id) && <Link href={`/me/reservations/${r.id}/review`} className="mt-3 inline-block text-sm font-semibold underline underline-offset-4" data-testid="write-review-link">후기 쓰기</Link>}
                {r.status === "accepted" && <Link href={`/me/disputes/new?reservation=${r.id}`} className="mt-3 inline-block text-sm text-muted-foreground underline underline-offset-4" data-testid="dispute-link">문제 신고</Link>}
                {r.status === "accepted" && quoteOf.get(r.id) && (
                  <div className="mt-3 border-l-2 pl-3 text-sm" data-testid="quote-block" data-status={quoteOf.get(r.id)!.status}>
                    <p>최종 금액 {formatPrice(quoteOf.get(r.id)!.amount)} · {QUOTE_STATUS_LABEL[quoteOf.get(r.id)!.status]}</p>
                    {quoteOf.get(r.id)!.note && <p className="mt-1 text-muted-foreground">{quoteOf.get(r.id)!.note}</p>}
                    {quoteOf.get(r.id)!.status === "proposed" && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <ActionForm action={respondQuoteAction} hidden={{ id: quoteOf.get(r.id)!.quote_id, action: "accept" }} label="금액 수락" variant="default" testId="quote-accept-form" />
                        <ActionForm action={respondQuoteAction} hidden={{ id: quoteOf.get(r.id)!.quote_id, action: "reject" }} label="거절" testId="quote-reject-form" />
                      </div>
                    )}
                    {!payNow && <p className="mt-1 text-xs text-muted-foreground">결제 기능은 아직 열리지 않았어요. 합의한 금액은 기록으로만 남아요.</p>}
                  </div>
                )}
                {r.status === "accepted" && <ContactBlock reservationId={r.id} contact={contacts.get(r.id)} otherLabel="전문가" />}
                {r.status === "accepted" && <ChangeBlock reservationId={r.id} change={latestChange.get(r.id)} past={r.event_day < today} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
