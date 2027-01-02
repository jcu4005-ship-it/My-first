import type { Metadata } from "next";
import Link from "next/link";

import { ContactBlock } from "@/components/contact-block";
import { ActionForm } from "@/components/forms/action-form";
import { MatePage } from "@/components/mate/mate-page";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { MoreMenu } from "@/components/mate/more-menu";
import { PaymentLine } from "@/components/payment-line";
import { Fold } from "@/components/ui/fold";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatClock, formatDue, formatMonthDay, formatPrice } from "@/lib/format";
import { canAnswer, isExpired } from "@/lib/products/answer-due";
import { getProviderInquiries } from "@/lib/products/inquiries";
import { CHANGE_KIND_LABEL, DECLINE_REASON_LABEL, EXPIRED_LABEL, PRICE_LABEL, QUOTE_STATUS_LABEL, getEventInfo, isPriceStep, getMyContacts, getMyPayments, getProviderChanges, getProviderPackageSizes, getProviderPaymentPlans, getProviderQuotes, getProviderReservations, testPaymentsEnabled, type ProviderReservation } from "@/lib/products/reservations";
import { cn } from "@/lib/utils";

import { cancelByProviderAction, proposeQuoteAction, respondChangeAction, respondReservationAction, withdrawQuoteAction } from "./actions";

export const metadata: Metadata = { title: "예약" };
export const instant = false;

const BADGE = { requested: ["답변 대기", "wait"], awaiting_payment: ["결제 대기", "wait"], accepted: ["예약 확정", "ok"], declined: ["거절됨", undefined], cancelled: ["취소됨", undefined] } as const;
/** 지난 날짜는 행사가 실제로 진행됐는지 알 수 없어 "완료"라고 하지 않는다 */
const badgeOf = (r: ProviderReservation) => isExpired(r) ? ([EXPIRED_LABEL, undefined] as const) : isPriceStep(r) ? ([PRICE_LABEL, "wait"] as const) : r.status === "cancelled" && r.ended_by === "customer" ? (["고객이 취소", undefined] as const) : r.is_past && r.status === "accepted" ? (["지난 행사", undefined] as const) : r.is_past && r.status === "requested" ? (["답변 없이 지남", undefined] as const) : BADGE[r.status];
const EMPTY = {
  requests: "답변할 요청이 없습니다",
  confirmed: "다가오는 확정 예약이 없습니다",
  past: "지난 예약이 없습니다",
} as const;
type Tab = keyof typeof EMPTY;

const PRICE_NOTES = [{ name: "amount", placeholder: "최종 금액(원), 예: 450000", numeric: true }, { name: "note", placeholder: "금액이 다른 이유 (고객에게 보입니다)" }];
/** 금액을 정하지 않고 확정한 예전 예약만 확정 뒤에 금액을 제안할 수 있다. 지난 예약에는 안내도 보이지 않는다 */
const canPropose = (r: ProviderReservation, paid = "unpaid") => r.status === "accepted" && !r.price_agreed && !r.is_past && paid === "unpaid";

/** 예약 한 건: 접히면 날짜와 고객 이름만, 펼치면 전부 */
function Head({ badge, tone, day, title }: { badge: string; tone?: string; day: string; title: string }) {
  return <><span className="m-badge" data-tone={tone}>{badge}</span><h2 className="m-date mt-3.5">{formatMonthDay(day)}</h2><p className="m-body mt-1 break-keep">{title}</p></>;
}
const Line = ({ badge, tone, day, name, extra, due }: { extra?: string; /** 답변 기한 */ due?: string; badge: string; tone?: string; day: string; name: string }) => <><span className="min-w-0"><span className="block font-semibold!">{formatMonthDay(day)}</span><span className="block truncate text-[16px]">{name}님</span>{due && <span className="block text-[16px] font-semibold! text-[var(--brand)]">{due}</span>}</span><span className="flex shrink-0 flex-col items-end gap-1"><span className="m-badge" data-tone={tone}>{badge}</span>{extra && <span className="m-badge" data-tone="wait">{extra}</span>}</span></>;

/** 고객·금액처럼 이름과 값이 나란한 줄 */
function Row({ label, strong, children, testId }: { label: string; strong?: boolean; children: React.ReactNode; testId?: string }) {
  return <><dt className="text-muted-foreground">{label}</dt><dd className={cn("min-w-0 whitespace-pre-line [overflow-wrap:anywhere]", strong && "m-strong")} data-testid={testId}>{children}</dd></>;
}

/** 받은 예약: 답변할 요청, 다가오는 확정 예약, 지난 예약 */
export default async function ProviderReservationsPage({ searchParams }: PageProps<"/provider/reservations">) {
  const sp = await searchParams;
  await requireActiveMember("/provider/reservations");
  const [items, changes, quotes, packageSizes, plans, contacts, payments, inquiries, infos, payNow] = await Promise.all([getProviderReservations(), getProviderChanges(), getProviderQuotes(), getProviderPackageSizes(), getProviderPaymentPlans(), getMyContacts(), getMyPayments(), getProviderInquiries().catch(() => []), getEventInfo(), testPaymentsEnabled()]);
  const quoteOf = new Map([...quotes].reverse().map((q) => [q.reservation_id, q]));
  const lists: Record<Tab, ProviderReservation[]> = { requests: [], confirmed: [], past: [] };
  for (const r of items) lists[r.is_past || r.status === "declined" || r.status === "cancelled" ? "past" : r.status === "requested" ? "requests" : "confirmed"].push(r);
  lists.confirmed.sort((a, b) => a.event_day.localeCompare(b.event_day));
  lists.requests.sort((a, b) => (a.answer_due_at ?? "").localeCompare(b.answer_due_at ?? "") || a.event_day.localeCompare(b.event_day)); // 답변 기한이 먼저 끝나는 것부터
  const now = new Date().getTime();
  const asks = lists.requests.length + changes.length;
  // 고른 칸이 없으면 답할 것이 있는 칸부터 보여 준다
  const tab: Tab = typeof sp.tab === "string" && sp.tab in EMPTY ? (sp.tab as Tab) : asks > 0 ? "requests" : lists.confirmed.length > 0 ? "confirmed" : lists.past.length > 0 ? "past" : "requests";
  const shown = lists[tab], asked = tab === "requests" ? changes : [];
  const only = shown.length + asked.length === 1, first = asked[0]?.request_id ?? shown[0]?.id; // 맨 위 한 건만 펼친다

  return (
    <MatePage testId="provider-reservations-page" wide>
      <div className="mt-[11px] flex h-9 items-center justify-between px-5">
        <h1 className="m-h1">예약</h1>
        <MoreMenu items={[{ label: "신고 내역 보기", href: "/me/disputes" }, { label: "참여 요청 확인하기", href: "/provider/events" }, { label: "하루 예약 수 바꾸기", href: "/provider/profile#capacity" }]} />
      </div>
      <nav aria-label="예약 나누어 보기" className="tabs mt-3 px-5">
        {([["requests", `요청 ${asks}`], ["confirmed", `확정 ${lists.confirmed.length}`], ["past", "지난 예약"]] as const).map(([k, label]) => <Link key={k} href={`?tab=${k}`} aria-current={k === tab ? "page" : undefined} className="tab" data-testid={`tab-${k}`}>{label}</Link>)}
        <Link href="/provider/inquiries" className="tab" data-testid="tab-inquiries">문의 {inquiries.filter((q) => q.status === "waiting").length}</Link>
      </nav>
      <div className="px-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-16 lg:[&>div]:col-span-2">
        {asked.map((c) => (
          <article key={c.request_id} className="border-b border-border" data-testid="provider-change" data-kind={c.kind}>
            <Fold open={c.request_id === first} only={only} line={<Line badge={CHANGE_KIND_LABEL[c.kind]} tone="wait" day={c.event_day} name={c.customer_nickname} />} head={<Head badge={CHANGE_KIND_LABEL[c.kind]} tone="wait" day={c.event_day} title={c.product_title} />}>
            <div className="pb-8">
            <dl className="m-body mt-3.5 grid grid-cols-[64px_1fr] gap-y-[7px]">
              <Row label="고객">{c.customer_nickname}님</Row>
              {c.new_day && <Row label="바꿀 날" strong>{formatMonthDay(c.new_day)}</Row>}
              {c.reason && <Row label="사유">{c.reason}</Row>}
            </dl>
            {c.kind === "reschedule" && <p className="mt-4 text-[16px] text-muted-foreground" data-testid="reschedule-note">승인해서 이 날짜가 마감되면, 그날 기다리던 다른 요청은 자동으로 거절되고 고객에게 사유를 알립니다.</p>}
            <ActionForm action={respondChangeAction} hidden={{ id: c.request_id, action: "approve" }} label="승인하기" testId="change-approve-form" variant="default" className="mt-5" buttonClassName="m-btn" />
            <details className="mt-2">
              <summary className="btn btn-red m-btn">거절하기</summary>
              <ActionForm action={respondChangeAction} hidden={{ id: c.request_id, action: "reject" }} label="거절하기" variant="danger" note={{ name: "note", placeholder: "거절 사유 (선택)" }} done="요청을 거절했습니다" testId="change-reject-form" className="mt-3 gap-3" buttonClassName="m-btn" />
            </details>
            </div>
            </Fold>
          </article>
        ))}
        {shown.length === 0 && asked.length === 0 && <div className="pt-5"><EmptyPhoto testId="provider-reservations-empty" photo="aisle" at="100% 85%" title={EMPTY[tab]} /></div>}
        {shown.map((r) => {
          const pay = payments.get(r.id), q = quoteOf.get(r.id), ask = r.status === "accepted" ? changes.find((c) => c.reservation_id === r.id) : undefined, inTime = canAnswer(r, now), info = infos.get(r.id), listed = r.consult ? null : pay?.amount ?? null, pricing = isPriceStep(r);
          const chat = <Link href={`/chat/${r.id}`} className="btn m-btn flex-1 basis-0" data-testid="chat-link">대화하기</Link>;
          return (
            <article key={r.id} className="border-b border-border" data-testid="provider-reservation" data-status={r.status} data-title={r.product_title}>
              <Fold id={`r-${r.id}`} open={r.id === first} only={only} line={<Line badge={badgeOf(r)[0]} tone={badgeOf(r)[1]} day={r.event_day} name={r.customer_nickname} extra={ask && CHANGE_KIND_LABEL[ask.kind]} due={r.status === "requested" && r.answer_due_at ? (inTime ? `${formatDue(r.answer_due_at)}까지 답변` : "답변 기한 지남") : undefined} />} head={<Head badge={badgeOf(r)[0]} tone={badgeOf(r)[1]} day={r.event_day} title={r.product_title} />}>
              <div className="pb-8">
              {ask && <div className="mt-4 rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" data-testid="change-asked">고객이 {ask.kind === "cancel" ? "취소를" : `${ask.new_day ? `${formatMonthDay(ask.new_day)}로 ` : ""}날짜 변경을`} 요청했습니다. 답하기 전까지는 이 날짜로 확정된 상태입니다.<Link href="?tab=requests" className="btn mt-3 w-full">요청에 답하기</Link></div>}
              <dl className="m-body mt-3.5 grid grid-cols-[64px_1fr] gap-y-[7px]">
                <Row label="고객">{r.customer_nickname}님</Row>
                {pay?.amount != null && <Row label={isPriceStep(r) ? "등록 금액" : "금액"} strong>{formatPrice(pay.amount)}</Row>}
                {r.selected_options.length > 0 && <Row label="옵션">{r.selected_options.map((o) => `${o.name}${o.extra_price > 0 ? ` (+${formatPrice(o.extra_price)})` : ""}`).join(", ")}</Row>}
                {info?.start_time && <Row label="시작">{formatClock(info.start_time)}</Row>}
                {info?.region && <Row label="지역">{info.region}</Row>}
                {(info?.venue || info?.venue_waiting) && <Row label="장소" testId="event-venue">{info.venue ?? "예약이 확정되면 보입니다"}</Row>}
                {r.customer_note && <Row label="요청" testId="provider-reservation-note">{r.customer_note}</Row>}
                {r.provider_note && !isExpired(r) && <Row label="내 메모">{r.provider_note}</Row>}
              </dl>
              {packageSizes.has(r.id) && <p className="m-note mt-3" data-testid="package-badge">행사 구성 예약의 일부입니다 (고객이 {packageSizes.get(r.id)}개 상품을 함께 예약했습니다)</p>}
              <PaymentLine payment={pay} />
              {r.end_note && <p className="m-note mt-3 break-keep" data-testid="customer-cancel-note">고객이 적은 취소 사유: {r.end_note}</p>}
              {isExpired(r) && <p className="m-note mt-3 break-keep" data-testid="expired-note">답변 기한이 지나 자동으로 마감되었습니다. 받을 수 없는 날은 일정에서 미리 닫아 주세요.</p>}
              {r.status === "requested" && r.answer_due_at && <p className="mt-4 rounded-2xl bg-notice px-4 py-3 text-[16px] break-keep text-notice-foreground" data-testid="answer-due">{inTime ? <><strong>{formatDue(r.answer_due_at)}까지</strong> 답해 주세요. 지나면 요청이 자동으로 마감됩니다.</> : "답변 기한이 지났습니다. 곧 자동으로 마감됩니다."}</p>}
              {r.status === "requested" && inTime && (
                <>
                  {!r.is_past && (listed === null ? (
                    <>
                      <p className="m-note mt-4 break-keep">상담 후 가격을 정하는 상품입니다. 적은 금액에 고객이 동의하면 확정됩니다.</p>
                      <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "accept" }} label="금액 보내고 수락하기" variant="default" note={PRICE_NOTES} done="금액을 보냈습니다" testId="reservation-price-form" className="mt-3 gap-3" buttonClassName="m-btn" />
                    </>
                  ) : (
                    <>
                      <p className="m-note mt-4 break-keep" data-testid="accept-price">수락하면 <strong>{formatPrice(listed)}</strong>으로 {payNow ? "결제를 기다립니다." : "바로 확정됩니다."}</p>
                      <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "accept" }} label="수락하기" variant="default" done="예약을 수락했습니다" testId="reservation-accept-form" className="mt-2" buttonClassName="m-btn" />
                      <details className="mt-2" data-testid="other-price">
                        <summary className="btn m-btn">다른 금액으로 수락하기</summary>
                        <p className="m-note mt-3 break-keep">고객이 이 금액에 동의하면 확정됩니다. 그때까지 날짜를 잡아 둡니다.</p>
                        <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "accept" }} label="금액 보내기" variant="default" note={PRICE_NOTES} done="금액을 보냈습니다" testId="reservation-price-form" className="mt-3 gap-3" buttonClassName="m-btn" />
                      </details>
                    </>
                  ))}
                  <div className="mt-2 flex">{chat}</div>
                  <details className="mt-2">
                    <summary className="btn btn-red m-btn">거절하기</summary>
                    <ActionForm action={respondReservationAction} hidden={{ id: r.id, action: "decline" }} label="거절하기" variant="danger" choice={{ name: "code", label: "거절 사유", options: Object.entries(DECLINE_REASON_LABEL).map(([value, label]) => ({ value, label })) }} note={{ name: "note", placeholder: "고객에게 전할 말 (선택)" }} done="요청을 거절했습니다" testId="reservation-decline-form" className="mt-3 gap-3" buttonClassName="m-btn" />
                  </details>
                </>
              )}
              {(r.status === "accepted" || r.status === "awaiting_payment") && (
                <>
                  {pay?.payment_due_at && <p className="mt-4 rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" data-testid="pay-due">고객이 <strong>{formatDue(pay.payment_due_at)}까지</strong> {pricing ? "금액에 동의하면" : "결제하면"} 확정됩니다. 그때까지 이 날짜를 잡아 둡니다. 답이 없으면 날짜가 다시 열립니다.</p>}
                  <div className="mt-5 flex">{chat}</div>
                  {(q || canPropose(r, pay?.payment_status)) && (
                    <div className="mt-6 border-t border-border pt-5" data-testid="quote-block" data-status={q?.status ?? "none"}>
                      {q ? <p className="m-body m-strong">최종 금액 {formatPrice(q.amount)} · {QUOTE_STATUS_LABEL.mate[q.status]}</p> : <p className="m-note">금액을 정하지 않고 확정한 예약입니다. 등록한 가격과 다르면 최종 금액을 제안해 주세요.</p>}
                      {plans.get(r.id) && <p className="m-note mt-1" data-testid="payment-plan">정산 금액: 수수료 정책이 정해지면 안내해 드립니다</p>}
                      {q?.status === "proposed" && !pricing && <ActionForm action={withdrawQuoteAction} hidden={{ id: q.quote_id }} label="금액 제안 취소하기" variant="danger" testId="quote-withdraw-form" className="mt-3" buttonClassName="m-btn" />}
                      {(pricing || ((!q || q.status === "rejected") && canPropose(r, pay?.payment_status))) && <ActionForm action={proposeQuoteAction} hidden={{ id: r.id }} label={pricing ? "금액 고쳐 보내기" : "금액 제안하기"} note={{ name: "amount", placeholder: "최종 금액(원), 예: 450000", numeric: true }} testId="quote-propose-form" className="mt-2 gap-3" buttonClassName="m-btn" />}
                    </div>
                  )}
                  {r.status === "accepted" && <ContactBlock reservationId={r.id} contact={contacts.get(r.id)} otherLabel="고객" past={r.is_past} />}
                  {!r.is_past && (
                    <details className="mt-6">
                      <summary className="btn btn-red m-btn">예약 취소하기</summary>
                      <ActionForm action={cancelByProviderAction} hidden={{ id: r.id }} label="예약 취소하기" variant="danger" done="예약을 취소했습니다" confirmText="예약을 취소할까요? 고객에게 알림이 갑니다." note={{ name: "reason", placeholder: "취소 사유 (필수, 고객에게 보입니다)" }} testId="provider-cancel-form" className="mt-3 gap-3" buttonClassName="m-btn" />
                    </details>
                  )}
                  {r.status === "accepted" && <Link href={`/me/disputes/new?reservation=${r.id}`} className="btn m-btn mt-2" data-testid="dispute-link">문제 신고하기</Link>}
                </>
              )}
              </div>
              </Fold>
            </article>
          );
        })}
      </div>
    </MatePage>
  );
}
