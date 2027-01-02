import type { Metadata } from "next";
import Link from "next/link";

import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { Thumb } from "@/components/media/thumb";
import { ActionForm } from "@/components/forms/action-form";
import { Flow } from "@/components/layout/flow";
import { StatusPill } from "@/components/forms/controls";
import { PaymentLine } from "@/components/payment-line";
import { ContactBlock } from "@/components/contact-block";
import { SimilarMates } from "@/components/reservations/similar-mates";
import { SiteHeader } from "@/components/site-header";
import { Fold } from "@/components/ui/fold";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatClock, formatDate, formatDue, formatMonthDay, formatPrice } from "@/lib/format";
import { canAnswer, isExpired, missedRequests, similarHref } from "@/lib/products/answer-due";
import { getProductThumbs } from "@/lib/products/public-queries";
import { kstToday } from "@/lib/products/schedule";
import { CHANGE_KIND_LABEL, CHANGE_STATUS_LABEL, DECLINE_REASON_LABEL, ORDER_STATUS_LABEL, getEventInfo, isPriceStep, reservationLabel, getMyChanges, getMyContacts, getMyOrders, getMyQuotes, QUOTE_STATUS_LABEL, getMyReservations, getMyReviewable, getMyPayments, testPaymentsEnabled, type EventInfo, type MyOrder, type MyReservation, type ReservationPayment } from "@/lib/products/reservations";

import { getMyDisputeWindows } from "@/lib/products/disputes";

import { cancelReservationAction, respondQuoteAction, withdrawChangeAction } from "./actions";

export const metadata: Metadata = { title: "내 예약" };
export const instant = false;

const TONE = { requested: "accent", awaiting_payment: "warn", accepted: "ok", declined: "muted", cancelled: "muted" } as const;

/** 예약 한 건: 접히면 날짜와 이름만, 펼치면 전부. 할 수 있는 일은 아래에 버튼으로 모은다 */
function Booking({ thumb, r, past, pay, open, only, asking, children }: { /** 메이트의 답을 기다리는 취소·날짜 변경 */ asking?: "cancel" | "reschedule"; pay: boolean; thumb?: { src: string | null; service: string }; r: MyReservation; past: boolean; open: boolean; only: boolean; children: React.ReactNode }) {
  // 행사가 실제로 진행됐는지는 알 수 없으므로 "완료"라고 하지 않는다
  const pill = <span className="flex flex-wrap justify-end gap-1.5"><StatusPill tone={past ? "muted" : TONE[r.status]}>{past && r.status === "accepted" ? "지난 행사" : reservationLabel(r)}</StatusPill>{asking && <StatusPill tone="warn">{asking === "cancel" ? "취소 확인 중" : "날짜 변경 확인 중"}</StatusPill>}{r.leaving_at && !past && <StatusPill tone="warn">활동 종료 예정</StatusPill>}</span>;
  return (
    <Fold id={`r-${r.id}`} open={open} only={only}
      line={<><Thumb {...thumb} size={56} /><span className="min-w-0 flex-1"><span className="block font-semibold!">{formatMonthDay(r.event_day)}</span><span className="block truncate text-[16px]">{r.product_title}</span></span>{pill}</>}
      head={<span className="flex items-start gap-4"><Thumb {...thumb} size={84} /><span className="min-w-0 flex-1"><span className="flex">{pill}</span><span className="mt-1.5 block text-[18px] leading-snug font-semibold! tracking-[-0.03em] break-keep">{r.product_title}</span><span className="mt-0.5 block text-[16px] text-muted-foreground">{r.provider_name}</span><span className="block text-[16px] font-semibold! text-[var(--brand)]">{formatDate(r.event_day)}</span></span></span>}>
      <div className="flex flex-col gap-3 pt-4 pb-5">
        <Flow status={r.status} past={past} pay={pay} price={isPriceStep(r)} />
        {children}
      </div>
    </Fold>
  );
}

/** 결제하기(메이트가 수락하고 금액이 정해진 뒤에만)·대화하기 */
function PayAndChat({ id, status, payment, payNow, past, now, price }: { now: number; id: string; status: string; payment?: ReservationPayment; payNow: boolean; past: boolean; /** 금액을 확인할 차례: 결제보다 금액이 먼저다 */ price: boolean }) {
  if (status !== "requested" && status !== "awaiting_payment" && status !== "accepted") return null;
  const due = status === "awaiting_payment" ? payment?.payment_due_at : null, open = !due || new Date(due).getTime() > now;
  return (
    <>
      {due && !price && <p className="rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" data-testid="pay-due">{open ? <><strong>{formatDue(due)}까지</strong> 결제하면 예약이 확정됩니다. 지나면 자동으로 취소됩니다.</> : "결제 기한이 지났습니다. 곧 자동으로 취소됩니다."}</p>}
      {payNow && !price && !past && status !== "requested" && open && payment?.payment_status === "unpaid" && <Link href={`/me/reservations/${id}/pay`} className="btn btn-1 w-full" data-testid="pay-link">결제하기</Link>}
      <Link href={`/chat/${id}`} className="btn w-full" data-testid="chat-link">대화하기</Link>
    </>
  );
}

const DisputeLink = ({ id }: { id: string }) => <Link href={`/me/disputes/new?reservation=${id}`} className="row border-t border-border" data-testid="dispute-link">문제 신고하기<Go /></Link>;
const ReviewLink = ({ id }: { id: string }) => <Link href={`/me/reservations/${id}/review`} className="btn btn-1 w-full" data-testid="write-review-link">후기 쓰기</Link>;

/** 시작 시간과 장소 한 줄. 정하지 않았으면 그렇다고 적는다 */
const infoLine = (i?: EventInfo) => i && (i.start_time || i.region || i.venue) ? [i.start_time ? `${formatClock(i.start_time)} 시작` : "시작 시간 미정", i.venue ? [i.region, i.venue].filter(Boolean).join(" ") : i.region ? `${i.region} (상세 장소 미정)` : "장소 미정"].join(", ") : null;

/** 화면에 보이는 순서: 답이 필요한 것, 확정, 응답 대기, 지난 예약, 취소·거절(접어 둔다) */
const ANSWER = 0, CONFIRMED = 1, WAITING = 2, PAST = 3, GONE = 4;

export default async function MyReservationsPage({ searchParams }: PageProps<"/me/reservations">) {
  await requireActiveMember("/me/reservations");
  const sp = await searchParams;
  const [all, orders, reviewable, changes, quotes, contacts, payments, payNow, windows, infos] = await Promise.all([getMyReservations(), getMyOrders(), getMyReviewable(), getMyChanges(), getMyQuotes(), getMyContacts(), getMyPayments(), testPaymentsEnabled(), getMyDisputeWindows(), getEventInfo()]);
  const quoteOf = new Map([...quotes].reverse().map((q) => [q.reservation_id, q])); // 예약별 최근 제안(합의된 것이 우선 보이도록 최신순 첫 값)
  const latestChange = new Map<string, (typeof changes)[number]>();
  for (const c of [...changes].reverse()) latestChange.set(c.reservation_id, c); // 예약별 가장 최근 요청
  const thumbs = await getProductThumbs(all.map((r) => r.product_slug));
  const today = kstToday();
  const now = new Date().getTime();
  const canReview = new Set(reviewable.map((r) => r.reservation_id));
  const byId = new Map(all.map((r) => [r.id, r]));
  const rank = (r: MyReservation) => r.status === "declined" || r.status === "cancelled" ? GONE : r.event_day < today ? PAST : r.status === "requested" ? WAITING : r.status === "awaiting_payment" ? ANSWER : quoteOf.get(r.id)?.status === "proposed" ? ANSWER : CONFIRMED;
  const inOrder = new Set(orders.flatMap((o) => o.items.map((i) => i.reservation_id)));
  // 행사 구성은 함께 예약한 상품을 한 묶음으로, 나머지는 한 건씩. 묶음의 순서는 그 안에서 가장 급한 예약을 따른다
  const groups: { order?: MyOrder; list: MyReservation[] }[] = [
    ...orders.map((order) => ({ order, list: order.items.map((i) => byId.get(i.reservation_id) ?? { ...i, id: i.reservation_id, event_day: order.event_day, selected_options: [], starting_price: null, customer_note: "", requested_at: "", responded_at: null }).sort((x, y) => rank(x) - rank(y)) })),
    ...all.filter((r) => !inOrder.has(r.id)).map((r) => ({ list: [r] })),
  ].filter((g) => g.list.length > 0);
  const soon = (d: string) => (d < today ? 1 : -1); // 다가오는 예약은 가까운 날부터, 지난 예약은 최근 것부터
  const sorted = groups.sort((x, y) => rank(x.list[0]) - rank(y.list[0]) || (x.list[0].event_day < y.list[0].event_day ? 1 : x.list[0].event_day > y.list[0].event_day ? -1 : 0) * soon(x.list[0].event_day));
  const kept = sorted.filter((g) => rank(g.list[0]) !== GONE), gone = sorted.filter((g) => rank(g.list[0]) === GONE);
  const only = kept.flatMap((g) => g.list).length === 1;
  const first = kept.flatMap((g) => g.list).find((r) => r.leaving_at && r.event_day >= today)?.id ?? kept.find((g) => rank(g.list[0]) < PAST)?.list[0].id; // 진행 중인 예약 중 맨 위 한 건만 펼친다. 메이트가 활동을 마칠 예정인 예약이 있으면 그것부터

  const missed = missedRequests(all, today).flatMap((r) => (r.category_slug ? [{ ...r, category_slug: r.category_slug }] : []));

  const card = (r: MyReservation, order?: MyOrder) => {
    const q = quoteOf.get(r.id), pay = payments.get(r.id), past = r.event_day < today, held = r.status === "accepted" || r.status === "awaiting_payment", price = isPriceStep(r), asked = !past && held && q?.status === "proposed", change = latestChange.get(r.id), live = held || r.status === "requested", info = infos.get(r.id), closed = price && pay?.payment_due_at != null && Date.parse(pay.payment_due_at) <= now;
    return (
      <li key={r.id} className="pane px-4" data-testid={order ? "my-order-item" : "my-reservation"} data-status={r.status} data-title={r.product_title}>
        <Booking thumb={thumbs.get(r.product_slug)} r={r} past={past} asking={r.status === "accepted" && latestChange.get(r.id)?.status === "pending" ? latestChange.get(r.id)!.kind : undefined} pay={payNow && !(r.status === "accepted" && pay?.payment_status === "unpaid")} open={r.id === first} only={only && rank(r) !== GONE}>
          <div className="flex flex-col gap-1.5 text-[16px] empty:hidden">
            {r.selected_options.length > 0 && <p>옵션: {r.selected_options.map((o) => o.name).join(", ")}</p>}
            {pay?.amount != null && !price && <p className="text-[20px] font-semibold! text-[var(--brand)]" data-testid="my-reservation-amount">{formatPrice(pay.amount)}</p>}
            {infoLine(info) ? <p data-testid="event-info">{infoLine(info)}</p> : live && !past && <p className="text-muted-foreground" data-testid="event-info">시간과 장소 미정</p>}
            <PaymentLine payment={pay} />
            {r.customer_note && r.customer_note !== order?.note && <p className="whitespace-pre-line">내 요청: {r.customer_note}</p>}
            {r.status === "declined" && r.end_code && r.end_code !== "other" && r.ended_by === "provider" && <p data-testid="decline-reason">거절 사유: {DECLINE_REASON_LABEL[r.end_code]}</p>}
            {r.status === "cancelled" && r.ended_by === "customer" && <p data-testid="ended-by">{r.end_code === "price" ? "금액에 동의하지 않아 예약을 진행하지 않았습니다." : "내가 취소한 예약입니다."}</p>}
            {r.provider_note && !isExpired(r) && q?.note !== r.provider_note && <p className="whitespace-pre-line" data-testid="my-reservation-provider-note">메이트 메모: {r.provider_note}</p>}
          </div>
          {held && q && (asked || q.status === "accepted") && !(past && q.status !== "accepted") && (
            <div className="hue rounded-2xl p-4 text-sm" data-hue="butter" data-testid="quote-block" data-status={q.status}>
              <p className="text-[18px] font-semibold!">최종 금액 {formatPrice(q.amount)} · {QUOTE_STATUS_LABEL.customer[q.status]}</p>
              {asked && pay?.amount != null && pay.amount !== q.amount && <p className="mt-1 text-[16px]">등록된 가격은 {formatPrice(pay.amount)}입니다.</p>}
              {q.note && <p className="mt-1 text-[16px]">메이트 설명: {q.note}</p>}
              {asked && price && <p className="mt-2 text-[16px] break-keep" data-testid="price-due">{closed || !pay?.payment_due_at ? "확인 기한이 지났습니다. 곧 자동으로 취소됩니다." : <><strong>{formatDue(pay.payment_due_at)}까지</strong> 동의하면 {payNow ? "결제할 수 있습니다" : "예약이 확정됩니다"}. 동의하지 않거나 기한이 지나면 예약은 진행되지 않습니다.</>}</p>}
              {asked && !closed && (
                <div className="mt-3 flex items-start gap-2">
                  <ActionForm action={respondQuoteAction} hidden={{ id: q.quote_id, action: "accept" }} label="이 금액에 동의하기" variant="default" done="금액에 동의했습니다" testId="quote-accept-form" className="flex-1 basis-0" buttonClassName="w-full" />
                  <ActionForm action={respondQuoteAction} hidden={{ id: q.quote_id, action: "reject" }} label="동의하지 않기" variant="danger" confirmText={price ? "동의하지 않으면 이 예약은 진행되지 않습니다. 계속할까요?" : undefined} done="동의하지 않았습니다" testId="quote-reject-form" className="flex-1 basis-0" buttonClassName="min-h-[52px]! w-full" />
                </div>
              )}
              {!payNow && !asked && <p className="mt-2 text-[14px] text-muted-foreground">결제 기능은 아직 열리지 않았습니다. 합의한 금액은 기록으로 남습니다.</p>}
            </div>
          )}
          {r.status === "requested" && r.answer_due_at && <p className="rounded-2xl bg-notice px-4 py-3 text-[16px] break-keep text-notice-foreground" data-testid="answer-due">{canAnswer(r, now) ? <><strong>{formatDue(r.answer_due_at)}까지</strong> 메이트의 답을 기다립니다. 답이 없으면 요청을 마감하고 알려 드립니다.</> : "답변 기한이 지났습니다. 곧 자동으로 마감됩니다."}</p>}
          {isExpired(r) && r.category_slug && <div data-testid="expired-note"><p className="text-[16px] break-keep">메이트가 기한 안에 답하지 않아 자동으로 마감되었습니다.</p>{!past && <Link href={similarHref({ ...r, category_slug: r.category_slug })} className="btn mt-3 w-full">이날 가능한 다른 메이트 보기</Link>}</div>}
          {r.leaving_at && !past && (
            <div className="rounded-2xl bg-notice px-4 py-3 text-[16px] break-keep text-notice-foreground" data-testid="mate-leaving">
              <p className="font-semibold!">메이트가 활동을 마칠 예정입니다</p>
              <p className="mt-1">아직 취소된 예약은 아닙니다. {r.event_day < kstToday(new Date(r.leaving_at)) ? "행사가 활동 종료 전이라 예정대로 진행할 수 있습니다." : `${formatMonthDay(kstToday(new Date(r.leaving_at)))}까지 예약이 취소될 수 있습니다.`}</p>
              {r.category_slug && <Link href={similarHref({ ...r, category_slug: r.category_slug })} className="btn mt-3 w-full" data-testid="leaving-similar">이날 가능한 다른 메이트 보기</Link>}
            </div>
          )}
          <PayAndChat id={r.id} status={r.status} payment={pay} payNow={payNow} past={past} now={now} price={price} />
          {canReview.has(r.id) && <ReviewLink id={r.id} />}
          {change && r.status === "accepted" && (
            <div className="flex flex-col gap-3" data-testid="change-block">
              <p className="text-[16px]" data-testid="change-status" data-status={change.status}>{CHANGE_KIND_LABEL[change.kind]}{change.new_day ? ` (${formatDate(change.new_day)}로)` : ""}: {CHANGE_STATUS_LABEL[change.status]}{change.response_note ? ` — ${change.response_note}` : ""}</p>
              {change.status === "pending" && <ActionForm action={withdrawChangeAction} hidden={{ id: change.request_id }} label="보낸 요청 취소하기" variant="danger" testId="change-withdraw-form" buttonClassName="w-full" />}
            </div>
          )}
          {r.status === "accepted" && <ContactBlock reservationId={r.id} contact={contacts.get(r.id)} otherLabel="메이트" past={past} />}
          {/* 자주 쓰지 않는 일은 한곳에 접어 둔다 (J9) */}
          <details data-testid="manage">
            <summary className="row border-t border-border font-semibold!">예약 관리<Go /></summary>
            <div className="[&>.row]:min-h-[52px]">
              <Link href={`/products/${r.product_slug}`} className="row border-t border-border">상품 상세 보기<Go /></Link>
              {live && !past && <Link href={`/me/reservations/${r.id}/info`} className="row border-t border-border" data-testid="info-link">시간과 장소 고치기<Go /></Link>}
              {r.status === "accepted" && !past && change?.status !== "pending" && <Link href={`/me/reservations/${r.id}/change`} className="row border-t border-border" data-testid="change-link">날짜 변경 요청하기<Go /></Link>}
              {r.status === "accepted" && <DisputeLink id={r.id} />}
              {r.status === "accepted" && !past && <Link href={`/me/reservations/${r.id}/cancel`} className="row border-t border-border text-destructive" data-testid="cancel-link">예약 취소하기<Go /></Link>}
              {(r.status === "requested" || (r.status === "awaiting_payment" && !price)) && <ActionForm action={cancelReservationAction} hidden={{ id: r.id }} label="요청 취소하기" variant="danger" confirmText="요청을 취소할까요?" done="요청을 취소했습니다" testId="reservation-cancel-form" className="border-t border-border pt-3" buttonClassName="w-full" />}
            </div>
          </details>
          {windows.get(r.id)?.is_open && <><DisputeLink id={r.id} /><p className="text-[14px] text-muted-foreground" data-testid="dispute-until">취소된 예약은 {formatDate(windows.get(r.id)!.until)}까지 신고할 수 있습니다.</p></>}
          {windows.get(r.id)?.is_open === false && <p className="text-[14px] text-muted-foreground" data-testid="dispute-over">신고할 수 있는 기간(취소 후 30일)이 지났습니다.</p>}
        </Booking>
      </li>
    );
  };
  const show = (g: (typeof groups)[number]) => {
    const o = g.order;
    if (!o) return card(g.list[0]);
    const lost = g.list.filter((r) => r.status === "declined" || r.status === "cancelled");
    return (
      <li key={o.order_id} data-testid="my-order" data-status={o.status}>
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-[18px] font-semibold!">{formatDate(o.event_day)} 행사 구성</h2>
          <StatusPill tone={o.event_day < today ? "muted" : o.status === "confirmed" ? "ok" : o.status === "pending" ? "accent" : o.status === "partial" ? "warn" : "muted"}>{o.event_day < today && o.status !== "closed" ? "지난 행사" : ORDER_STATUS_LABEL[o.status]}</StatusPill>
        </div>
        {lost.length > 0 && lost.length < g.list.length && o.event_day >= today && (
          <div className="mt-2 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="order-partial-notice">
            {lost.some((r) => r.status === "declined" && !isExpired(r)) ? "거절된 예약이 있습니다." : lost.some(isExpired) ? "답이 없어 마감된 예약이 있습니다." : "취소한 예약이 있습니다."} 나머지 예약은 그대로 유지됩니다.
            <Link href="/me/plans" className="btn mt-3 w-full" data-testid="order-to-plans">빠진 직군 다시 찾기</Link>
          </div>
        )}
        <ul className="mt-3 flex flex-col gap-3">{g.list.map((r) => card(r, o))}</ul>
        {o.note && <p className="mt-3 whitespace-pre-line text-sm">내 요청: {o.note}</p>}
      </li>
    );
  };

  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="my-reservations-page">
        <AppBar back="/me" title="내 예약"><Link href="/me/disputes" className="btn px-3!" data-testid="my-disputes-link">신고 내역 보기</Link></AppBar>
        {sp.requested === "1" && (
          <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="reservation-requested">
            예약을 요청했습니다. 메이트가 수락하면 알림으로 알려 드립니다. 기한 안에 답이 없으면 요청을 마감하고 알려 드립니다. {payNow ? "그때 결제하면 예약이 확정됩니다." : "아직 결제된 금액은 없습니다."}
          </p>
        )}
        {sp.paid === "1" && (
          <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="reservation-paid">테스트 결제를 마쳤고 예약이 확정됐습니다. 실제 돈은 빠져나가지 않았습니다.</p>
        )}
        {sp.cancelled === "1" && <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" role="status" data-testid="reservation-cancelled">예약을 취소했습니다. 메이트에게 알림을 보냈습니다.</p>}
        {sp.info === "1" && <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" role="status" data-testid="info-saved">시간과 장소를 저장했습니다.</p>}
        {sp.changed === "1" && <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-[16px] text-notice-foreground" role="status">날짜 변경을 요청했습니다. 메이트가 승인하면 알림으로 알려 드립니다.</p>}
        {sp.reviewed === "1" && (
          <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="review-posted">후기를 등록했습니다. 소중한 후기 감사합니다.</p>
        )}
        {sp.ordered === "1" && (
          <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="order-requested">
            메이트마다 예약을 따로 만들었습니다. 아래에서 진행 상황을 확인해 주세요. 아직 결제된 금액은 없습니다.
          </p>
        )}
        {missed.length > 0 && <div className="mt-6 flex flex-col gap-4">{missed.map((r) => <SimilarMates key={r.id} r={r} />)}</div>}
        {groups.length === 0 && <EmptyPhoto testId="my-reservations-empty" photo="aisle" at="100% 85%" title="아직 예약 요청이 없습니다"><Link href="/providers" className="btn btn-1 mt-5">메이트 찾기</Link></EmptyPhoto>}
        {kept.length > 0 && <ul className="mt-6 flex flex-col gap-4" data-testid="my-reservation-list">{kept.map(show)}</ul>}
        {gone.length > 0 && kept.length === 0 && <p className="mt-6 text-[16px]">진행 중인 예약이 없습니다.</p>}
        {gone.length > 0 && (
          <details className="mt-6 border-t border-border" data-testid="my-gone">
            <summary className="row font-semibold!">취소·거절된 예약 {gone.flatMap((g) => g.list).length}건<Go /></summary>
            <ul className="mt-3 flex flex-col gap-4">{gone.map(show)}</ul>
          </details>
        )}
      </main>
    </>
  );
}
