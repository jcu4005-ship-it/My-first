import type { Metadata } from "next";
import Link from "next/link";

import { ContactBlock } from "@/components/contact-block";
import { ActionForm } from "@/components/forms/action-form";
import { MatePage } from "@/components/mate/mate-page";
import { MoreMenu } from "@/components/mate/more-menu";
import { PaymentLine } from "@/components/payment-line";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatMonthDay, formatPrice } from "@/lib/format";
import { CHANGE_KIND_LABEL, QUOTE_STATUS_LABEL, getMyContacts, getMyPayments, getProviderChanges, getProviderPackageSizes, getProviderPaymentPlans, getProviderQuotes, getProviderReservations, type ProviderReservation } from "@/lib/products/reservations";
import { cn } from "@/lib/utils";

import { cancelByProviderAction, proposeQuoteAction, respondChangeAction, respondReservationAction, withdrawQuoteAction } from "./actions";

export const metadata: Metadata = { title: "예약" };
export const instant = false;

const BADGE = { requested: ["답변 대기", "wait"], accepted: ["예약 확정", "ok"], declined: ["거절됨", undefined], cancelled: ["취소됨", undefined] } as const;
const EMPTY = {
  requests: "답변할 요청이 없습니다. 날짜를 열어 두면 고객이 요청할 수 있습니다.",
  confirmed: "다가오는 확정 예약이 없습니다.",
  past: "지난 예약이 없습니다.",
} as const;
type Tab = keyof typeof EMPTY;

const card = "scroll-mt-20 border-b border-border pt-7 pb-8";

/** 고객·금액처럼 이름과 값이 나란한 줄 */
function Row({ label, strong, children, testId }: { label: string; strong?: boolean; children: React.ReactNode; testId?: string }) {
  return <><dt className="text-muted-foreground">{label}</dt><dd className={cn("min-w-0 whitespace-pre-line [overflow-wrap:anywhere]", strong && "m-strong")} data-testid={testId}>{children}</dd></>;
}

/** 받은 예약: 답변할 요청, 다가오는 확정 예약, 지난 예약 */
export default async function ProviderReservationsPage({ searchParams }: PageProps<"/provider/reservations">) {
  const sp = await searchParams;
  await requireActiveMember("/provider/reservations");
  const [items, changes, quotes, packageSizes, plans, contacts, payments] = await Promise.all([getProviderReservations(), getProviderChanges(), getProviderQuotes(), getProviderPackageSizes(), getProviderPaymentPlans(), getMyContacts(), getMyPayments()]);
  const quoteOf = new Map([...quotes].reverse().map((q) => [q.reservation_id, q]));
  const lists: Record<Tab, ProviderReservation[]> = { requests: [], confirmed: [], past: [] };
  for (const r of items) lists[r.is_past || r.status === "declined" || r.status === "cancelled" ? "past" : r.status === "requested" ? "requests" : "confirmed"].push(r);
  for (const k of ["requests", "confirmed"] as const) lists[k].sort((a, b) => a.event_day.localeCompare(b.event_day));
  const asks = lists.requests.length + changes.length;
  // 고른 칸이 없으면 답할 것이 있는 칸부터 보여 준다
  const tab: Tab = typeof sp.tab === "string" && sp.tab in EMPTY ? (sp.tab as Tab) : asks > 0 ? "requests" : lists.confirmed.length > 0 ? "confirmed" : lists.past.length > 0 ? "past" : "requests";
  const shown = lists[tab];

  return (
    <MatePage testId="provider-reservations-page">
      <div className="mt-[11px] flex h-9 items-center justify-between px-5">
        <h1 className="m-h1">예약</h1>
        <MoreMenu items={[{ label: "신고 내역", href: "/me/disputes" }, { label: "행사 참여 요청", href: "/provider/events" }, { label: "하루 예약 수 바꾸기", href: "/provider/profile#capacity" }]} />
      </div>
      <nav aria-label="예약 나누어 보기" className="mt-5 flex gap-6 border-b border-border px-5">
        {([["requests", `요청 ${asks}`], ["confirmed", `확정 ${lists.confirmed.length}`], ["past", "지난 예약"]] as const).map(([k, label]) => <Link key={k} href={`?tab=${k}`} aria-current={k === tab ? "page" : undefined} className={cn("m-body border-b-2 pt-[9px] pb-[12px]", k === tab ? "m-strong border-foreground" : "border-transparent text-muted-foreground")} data-testid={`tab-${k}`}>{label}</Link>)}
      </nav>
      <div className="px-5">
        {tab === "requests" && changes.map((c) => (
          <article key={c.request_id} className={card} data-testid="provider-change" data-kind={c.kind}>
            <span className="m-badge" data-tone="wait">{CHANGE_KIND_LABEL[c.kind]}</span>
            <h2 className="m-date mt-3.5">{formatMonthDay(c.event_day)}</h2>
            <p className="m-body mt-1 break-keep">{c.product_title}</p>
            <dl className="m-body mt-3.5 grid grid-cols-[64px_1fr] gap-y-[7px]">
              <Row label="고객">{c.customer_nickname}님</Row>
              {c.new_day && <Row label="바꿀 날" strong>{formatMonthDay(c.new_day)}</Row>}
              {c.reason && <Row label="사유">{c.reason}</Row>}
            </dl>
            <ActionForm action={respondChangeAction} hidden={{ id: c.request_id, action: "approve" }} label="승인하기" testId="change-approve-form" className="mt-5" buttonClassName="m-btn" />
            <details className="m-fold mt-1">
              <summary className="m-body m-danger">거절하기</summary>
              <ActionForm action={respondChangeAction} hidden={{ id: c.request_id, action: "reject" }} label="거절 보내기" note={{ name: "note", placeholder: "거절 사유 (선택)" }} testId="change-reject-form" className="gap-3" buttonClassName="m-btn m-line" />
            </details>
          </article>
        ))}
        {shown.length === 0 && !(tab === "requests" && changes.length > 0) && <p className="m-body py-8 text-muted-foreground" data-testid="provider-reservations-empty">{EMPTY[tab]}</p>}
        {shown.map((r) => {
          const pay = payments.get(r.id), q = quoteOf.get(r.id);
          const chat = <Link href={`/chat/${r.id}`} className="m-btn m-line flex-1 basis-0" data-testid="chat-link">대화하기</Link>;
          return (
            <article key={r.id} id={`r-${r.id}`} className={card} data-testid="provider-reservation" data-status={r.status} data-title={r.product_title}>
              <span className="m-badge" data-tone={BADGE[r.status][1]}>{BADGE[r.status][0]}</span>
              <h2 className="m-date mt-3.5">{formatMonthDay(r.event_day)}</h2>
              <p className="m-body mt-1 break-keep">{r.product_title}</p>
              <dl className="m-body mt-3.5 grid grid-cols-[64px_1fr] gap-y-[7px]">
                <Row label="고객">{r.customer_nickname}님</Row>
                {pay?.amount != null && <Row label="금액" strong>{formatPrice(pay.amount)}</Row>}
                {r.selected_options.length > 0 && <Row label="옵션">{r.selected_options.map((o) => `${o.name}${o.extra_price > 0 ? ` (+${formatPrice(o.extra_price)})` : ""}`).join(", ")}</Row>}
                {r.customer_note && <Row label="요청" testId="provider-reservation-note">{r.customer_note}</Row>}
                {r.provider_note && <Row label="내 메모">{r.provider_note}</Row>}
              </dl>
              {packageSizes.has(r.id) && <p className="m-note mt-3" data-testid="package-badge">행사 구성 예약의 일부예요 (고객이 {packageSizes.get(r.id)}개 상품을 함께 예약했어요)</p>}
              <PaymentLine payment={pay} />
              {r.status === "requested" && (
                <>
                  <div className="mt-[19px] flex items-start gap-2">
                    {!r.is_past && <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "accept" }} label="수락하기" testId="reservation-accept-form" className="flex-1 basis-0" buttonClassName="m-btn" />}
                    {chat}
                  </div>
                  <details className="m-fold mt-1">
                    <summary className="m-body m-danger">거절하기</summary>
                    <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "decline" }} label="거절 보내기" note={{ name: "note", placeholder: "거절 사유 (선택)" }} testId="reservation-decline-form" className="gap-3" buttonClassName="m-btn m-line" />
                  </details>
                </>
              )}
              {r.status === "accepted" && (
                <>
                  <div className="mt-5 flex">{chat}</div>
                  <div className="mt-6 border-t border-border pt-5" data-testid="quote-block" data-status={q?.status ?? "none"}>
                    {q ? <p className="m-body m-strong">최종 금액 {formatPrice(q.amount)} · {QUOTE_STATUS_LABEL[q.status]}</p> : <p className="m-note">등록한 가격과 달라지면 최종 금액을 제안해 주세요.</p>}
                    {plans.get(r.id) && <p className="m-note mt-1" data-testid="payment-plan">정산 금액: 수수료 정책이 정해지면 안내해 드려요</p>}
                    {q?.status === "proposed" && <ActionForm action={withdrawQuoteAction} hidden={{ id: q.quote_id }} label="제안 철회" testId="quote-withdraw-form" className="mt-3" buttonClassName="m-btn m-line" />}
                    {(!q || q.status === "rejected") && !r.is_past && (pay?.payment_status ?? "unpaid") === "unpaid" && <ActionForm action={proposeQuoteAction} hidden={{ id: r.id }} label="금액 제안" note={{ name: "amount", placeholder: "최종 금액(원), 예: 450000" }} testId="quote-propose-form" className="mt-2 gap-3" buttonClassName="m-btn m-line" />}
                  </div>
                  <ContactBlock reservationId={r.id} contact={contacts.get(r.id)} otherLabel="고객" />
                  {!r.is_past && (
                    <details className="m-fold mt-5">
                      <summary className="m-body m-danger">예약 취소하기</summary>
                      <ActionForm action={cancelByProviderAction} hidden={{ id: r.id }} label="예약 취소" confirmText="확정된 예약을 취소할까요? 고객에게 알림이 가요." note={{ name: "reason", placeholder: "취소 사유 (필수, 고객에게 보여요)" }} testId="provider-cancel-form" className="gap-3" buttonClassName="m-btn m-line" />
                    </details>
                  )}
                  <Link href={`/me/disputes/new?reservation=${r.id}`} className="m-note flex min-h-11 items-center justify-center" data-testid="dispute-link">문제 신고</Link>
                </>
              )}
            </article>
          );
        })}
      </div>
    </MatePage>
  );
}
