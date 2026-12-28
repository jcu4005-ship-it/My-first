import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
import { ORDER_STATUS_LABEL, RESERVATION_STATUS_LABEL, getMyOrders, getMyReservations, getMyReviewable } from "@/lib/products/reservations";

import { cancelReservationAction } from "./actions";

export const metadata: Metadata = { title: "내 예약 요청" };
export const instant = false;

const TONE = { requested: "accent", accepted: "ok", declined: "muted", cancelled: "muted" } as const;

export default async function MyReservationsPage({ searchParams }: PageProps<"/me/reservations">) {
  await requireActiveMember("/me/reservations");
  const sp = await searchParams;
  const [all, orders, reviewable] = await Promise.all([getMyReservations(), getMyOrders(), getMyReviewable()]);
  const canReview = new Set(reviewable.map((r) => r.reservation_id));
  const inOrder = new Set(orders.flatMap((o) => o.items.map((i) => i.reservation_id)));
  const items = all.filter((r) => !inOrder.has(r.id)); // 패키지 주문에 속한 요청은 아래 주문 묶음에서 보여 준다

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="my-reservations-page">
        <Link href="/me" className="text-sm text-muted-foreground">← 마이페이지</Link>
        <Link href="/me/disputes" className="ml-4 text-sm text-muted-foreground underline underline-offset-4" data-testid="my-disputes-link">신고 내역</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">내 예약 요청</h1>
        {sp.requested === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="reservation-requested">
            예약을 요청했어요. 사업자가 수락하면 알림으로 알려 드려요. 아직 결제는 없어요.
          </p>
        )}
        {sp.reviewed === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="review-posted">후기를 등록했어요. 소중한 후기 감사합니다.</p>
        )}
        {sp.ordered === "1" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="order-requested">
            여러 사업자에게 요청했어요. 사업자마다 따로 응답해요. 아직 결제는 없어요.
          </p>
        )}
        {orders.length > 0 && (
          <section className="mt-8" data-testid="my-orders">
            <h2 className="text-lg font-semibold">패키지 요청</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {orders.map((o) => (
                <li key={o.order_id} className="border p-4" data-testid="my-order" data-status={o.status}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">행사일 {formatDate(o.event_day)}</span>
                    <StatusPill tone={o.status === "confirmed" ? "ok" : o.status === "pending" ? "accent" : o.status === "partial" ? "warn" : "muted"}>{ORDER_STATUS_LABEL[o.status]}</StatusPill>
                  </div>
                  {o.status === "partial" && (
                    <p className="mt-2 bg-notice px-3 py-2 text-sm text-notice-foreground" data-testid="order-partial-notice">
                      일부 사업자가 거절했어요. 확정된 예약은 그대로 유지돼요. 이후 처리 방식은 정해지면 안내해 드려요. 급하면 사업자나 고객센터에 문의해 주세요.
                    </p>
                  )}
                  <ul className="mt-3 flex flex-col gap-2">
                    {o.items.map((i) => (
                      <li key={i.reservation_id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm" data-testid="my-order-item" data-status={i.status}>
                        <span><Link href={`/products/${i.product_slug}`} className="font-medium underline-offset-4 hover:underline">{i.product_title}</Link> <span className="text-muted-foreground">· {i.provider_name}</span></span>
                        <StatusPill tone={i.status === "accepted" ? "ok" : i.status === "requested" ? "accent" : "muted"}>{RESERVATION_STATUS_LABEL[i.status]}</StatusPill>
                        {i.status === "accepted" && <Link href={`/me/disputes/new?reservation=${i.reservation_id}`} className="text-sm text-muted-foreground underline underline-offset-4" data-testid="dispute-link">문제 신고</Link>}
                        {canReview.has(i.reservation_id) && <Link href={`/me/reservations/${i.reservation_id}/review`} className="text-sm font-semibold underline underline-offset-4" data-testid="write-review-link">후기 쓰기</Link>}
                        {i.provider_note && <span className="w-full text-muted-foreground">사업자 메모: {i.provider_note}</span>}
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
          <ul className="mt-8 flex flex-col gap-3" data-testid="my-reservation-list">
            {items.map((r) => (
              <li key={r.id} className="border p-4" data-testid="my-reservation" data-status={r.status} data-title={r.product_title}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/products/${r.product_slug}`} className="font-semibold underline-offset-4 hover:underline">{r.product_title}</Link>
                  <StatusPill tone={TONE[r.status]}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{r.provider_name}</p>
                <p className="mt-2 text-sm">행사일 {formatDate(r.event_day)}</p>
                {r.selected_options.length > 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">옵션: {r.selected_options.map((o) => o.name).join(", ")}</p>
                )}
                {r.starting_price != null && <p className="mt-1 text-xs text-muted-foreground">시작가 {formatPrice(r.starting_price)} (안내용, 실제 금액은 상담으로 정해져요)</p>}
                {r.customer_note && <p className="mt-2 whitespace-pre-line text-sm">내 요청: {r.customer_note}</p>}
                {r.provider_note && <p className="mt-2 whitespace-pre-line text-sm" data-testid="my-reservation-provider-note">사업자 메모: {r.provider_note}</p>}
                {r.status === "requested" && (
                  <ActionForm action={cancelReservationAction} hidden={{ id: r.id }} label="요청 취소" confirmText="요청을 취소할까요?" testId="reservation-cancel-form" className="mt-3" />
                )}
                {canReview.has(r.id) && <Link href={`/me/reservations/${r.id}/review`} className="mt-3 inline-block text-sm font-semibold underline underline-offset-4" data-testid="write-review-link">후기 쓰기</Link>}
                {r.status === "accepted" && <Link href={`/me/disputes/new?reservation=${r.id}`} className="ml-4 mt-3 inline-block text-sm text-muted-foreground underline underline-offset-4" data-testid="dispute-link">문제 신고</Link>}
                {r.status === "accepted" && <p className="mt-3 text-xs text-muted-foreground">확정된 예약의 취소·변경은 사업자와 직접 이야기해 주세요. (앱에서의 취소는 정책이 정해지면 열려요)</p>}
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
