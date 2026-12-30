import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { PaymentLine } from "@/components/payment-line";
import { ContactBlock } from "@/components/contact-block";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
import { CHANGE_KIND_LABEL, RESERVATION_STATUS_LABEL, getMyContacts, getMyPayments, getProviderChanges, getProviderPackageSizes, getProviderPaymentPlans, getProviderQuotes, getProviderReservations, QUOTE_STATUS_LABEL } from "@/lib/products/reservations";

import { cancelByProviderAction, proposeQuoteAction, respondChangeAction, respondReservationAction, withdrawQuoteAction } from "./actions";

export const metadata: Metadata = { title: "받은 예약" };
export const instant = false;

const TONE = { requested: "accent", accepted: "ok", declined: "muted", cancelled: "muted" } as const;

export default async function ProviderReservationsPage() {
  await requireActiveMember("/provider/reservations");
  const [items, changes, quotes, packageSizes, plans, contacts, payments] = await Promise.all([getProviderReservations(), getProviderChanges(), getProviderQuotes(), getProviderPackageSizes(), getProviderPaymentPlans(), getMyContacts(), getMyPayments()]);
  const quoteOf = new Map([...quotes].reverse().map((q) => [q.reservation_id, q]));

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-reservations-page">
        <Link href="/provider" className="text-sm text-muted-foreground">← 메이트 홈</Link>
        <Link href="/me/disputes" className="ml-4 text-sm text-muted-foreground underline underline-offset-4">신고 내역</Link>
        <h1 className="mt-4">받은 예약</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          수락해야 예약이 확정돼요. 하루 예약 가능 수가 다 차면 그날은 모든 상품에서 마감되고, 남은 요청은 자동으로 거절돼요. 확정된 예약의 취소·날짜 변경은 고객이 요청하면 여기서 승인하거나 거절해요.
        </p>
        {changes.length > 0 && (
          <section className="mt-8" data-testid="provider-changes">
            <h2 className="font-semibold">취소·변경 요청 {changes.length}건</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {changes.map((c) => (
                <li key={c.request_id} className="border border-foreground p-4" data-testid="provider-change" data-kind={c.kind}>
                  <p className="font-semibold">{c.product_title}</p>
                  <p className="mt-1 text-sm">{CHANGE_KIND_LABEL[c.kind]} · 고객 {c.customer_nickname}</p>
                  <p className="mt-1 text-sm text-muted-foreground">행사일 {formatDate(c.event_day)}{c.new_day ? ` → ${formatDate(c.new_day)}` : ""}</p>
                  {c.reason && <p className="mt-2 whitespace-pre-line text-sm">사유: {c.reason}</p>}
                  <div className="mt-3 flex flex-col gap-2">
                    <ActionForm action={respondChangeAction} hidden={{ id: c.request_id, action: "approve" }} label="승인" variant="default" testId="change-approve-form" />
                    <ActionForm action={respondChangeAction} hidden={{ id: c.request_id, action: "reject" }} label="거절" note={{ name: "note", placeholder: "거절 사유 (선택)" }} testId="change-reject-form" />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="provider-reservations-empty">
            <p className="font-semibold">아직 받은 요청이 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">공개 중인 상품에 예약 가능한 날짜를 열어 두면 고객이 요청할 수 있어요.</p>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-4">
            {items.map((r) => (
              <li key={r.id} className="flex items-start gap-4 rounded-2xl bg-white p-4" data-testid="provider-reservation" data-status={r.status} data-title={r.product_title}>
                <DayMark day={r.event_day} />
                <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[17px] leading-snug font-semibold tracking-[-0.03em] break-keep">{r.product_title}</span>
                  <StatusPill tone={TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
                </div>
                {packageSizes.has(r.id) && <p className="mt-2 text-xs text-muted-foreground" data-testid="package-badge">행사 구성 예약의 일부예요 (고객이 {packageSizes.get(r.id)}개 상품을 함께 예약했어요)</p>}
                <p className="mt-2 text-sm">{r.is_past ? "지난 날짜 · " : ""}요청 고객 {r.customer_nickname}</p>
                {r.selected_options.length > 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">옵션: {r.selected_options.map((o) => `${o.name}${o.extra_price > 0 ? ` (+${formatPrice(o.extra_price)})` : ""}`).join(", ")}</p>
                )}
                {payments.get(r.id)?.amount != null && <p className="mt-1 text-[15px] font-semibold">{formatPrice(payments.get(r.id)!.amount!)}</p>}
                <PaymentLine payment={payments.get(r.id)} />
                {(r.status === "requested" || r.status === "accepted") && <Link href={`/chat/${r.id}`} className="mt-1 inline-flex min-h-9 items-center text-sm underline underline-offset-4" data-testid="chat-link">대화하기</Link>}
                {r.customer_note && <p className="mt-2 whitespace-pre-line text-sm" data-testid="provider-reservation-note">고객 요청: {r.customer_note}</p>}
                {r.provider_note && <p className="mt-2 text-sm text-muted-foreground">내 메모: {r.provider_note}</p>}
                {r.status === "accepted" && (() => {
                  const q = quoteOf.get(r.id);
                  return (
                    <div className="mt-3 border-l-2 pl-3 text-sm" data-testid="quote-block" data-status={q?.status ?? "none"}>
                      {q ? <p>최종 금액 {formatPrice(q.amount)} · {QUOTE_STATUS_LABEL[q.status]}</p> : <p className="text-muted-foreground">등록한 가격과 달라지면 최종 금액을 제안해 주세요</p>}
                      {plans.get(r.id) && (
                        <p className="mt-1 text-xs text-muted-foreground" data-testid="payment-plan">
                          정산 금액: 수수료 정책이 정해지면 안내해 드려요
                        </p>
                      )}
                      {q?.status === "proposed" && <ActionForm action={withdrawQuoteAction} hidden={{ id: q.quote_id }} label="제안 철회" testId="quote-withdraw-form" className="mt-2" />}
                      {(!q || q.status === "rejected") && !r.is_past && (payments.get(r.id)?.payment_status ?? "unpaid") === "unpaid" && (
                        <ActionForm action={proposeQuoteAction} hidden={{ id: r.id }} label="금액 제안" variant="default" note={{ name: "amount", placeholder: "최종 금액(원), 예: 450000" }} testId="quote-propose-form" className="mt-2" />
                      )}
                    </div>
                  );
                })()}
                {r.status === "accepted" && <ContactBlock reservationId={r.id} contact={contacts.get(r.id)} otherLabel="고객" />}
                {r.status === "accepted" && !r.is_past && (
                  <ActionForm action={cancelByProviderAction} hidden={{ id: r.id }} label="예약 취소" confirmText="확정된 예약을 취소할까요? 고객에게 알림이 가요." note={{ name: "reason", placeholder: "취소 사유 (필수, 고객에게 보여요)" }} testId="provider-cancel-form" className="mt-3" />
                )}
                {r.status === "accepted" && <Link href={`/me/disputes/new?reservation=${r.id}`} className="mt-3 inline-block text-sm text-muted-foreground underline underline-offset-4" data-testid="dispute-link">문제 신고</Link>}
                {r.status === "requested" && (
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start">
                    {!r.is_past && (
                      <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "accept" }} label="수락" variant="default" testId="reservation-accept-form" />
                    )}
                    <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "decline" }} label="거절" note={{ name: "note", placeholder: "거절 사유 (선택)" }} testId="reservation-decline-form" />
                  </div>
                )}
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
