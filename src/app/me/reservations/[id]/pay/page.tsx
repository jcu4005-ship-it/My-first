import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { BookingHead } from "@/components/layout/booking-head";
import { AppBar } from "@/components/layout/app-bar";
import { Steps } from "@/components/layout/steps";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDateTime, formatPrice } from "@/lib/format";
import { basePriceLabel, isHall } from "@/lib/products/hall-quote";
import { getPublicProduct } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";
import { getMyPayments, getMyReservations, testPaymentsEnabled } from "@/lib/products/reservations";

import { PayForm } from "./pay-form";

export const metadata: Metadata = { title: "결제 확인" };
export const instant = false;

export default async function PayPage({ params }: PageProps<"/me/reservations/[id]/pay">) {
  const { id } = await params;
  await requireActiveMember(`/me/reservations/${id}/pay`);
  const [enabled, reservations, payments] = await Promise.all([testPaymentsEnabled(), getMyReservations(), getMyPayments()]);
  const r = reservations.find((x) => x.id === id);
  if (!r) notFound();
  const pay = payments.get(id);
  // 결제가 꺼진 환경(운영), 메이트가 아직 수락하지 않은 예약, 이미 끝난 예약이면 예약 목록으로
  if (!enabled || !pay || pay.payment_status !== "unpaid" || (r.status !== "awaiting_payment" && r.status !== "accepted")) redirect("/me/reservations");
  const product = await getPublicProduct(r.product_slug);
  const listed = (r.starting_price ?? 0) + r.selected_options.reduce((n, o) => n + o.extra_price, 0);
  return (
    <>
      <SiteHeader tabBar={false} pcOnly />
      <main className="mx-auto w-full max-w-lg flex-1 px-5 pb-16" data-testid="pay-page">
        <AppBar back="/me/reservations" title="결제 확인" />
        <Steps now={3} labels={["요청", "수락", "결제"]} />
        <p className="mt-4 rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="pay-test-notice"><strong>테스트 결제입니다.</strong> 카드 정보를 받지 않고, 실제 돈이 빠져나가지 않습니다.</p>
        {pay.payment_due_at && <p className="mt-3 text-[16px]" data-testid="pay-due"><strong className="font-semibold!">{formatDateTime(pay.payment_due_at)}까지</strong> 결제하면 예약이 확정됩니다.</p>}
        <BookingHead thumb={product ? { src: publicImageUrl("product-photos", product.photos[0]?.path), service: product.category_slug } : undefined} title={r.product_title} sub={r.provider_name} day={r.event_day} />
        <section className="pane mt-3 p-5">
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-[16px] [&_dd]:text-right">
            {pay.amount === listed ? (
              <>
                <dt>{basePriceLabel(Boolean(product && isHall(product)), product?.price_type)}</dt><dd>{formatPrice(r.starting_price ?? 0)}</dd>
                {r.selected_options.map((o) => <div key={o.name} className="contents"><dt>{o.name}</dt><dd>{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</dd></div>)}
              </>
            ) : <><dt>합의한 최종 금액</dt><dd>{formatPrice(pay.amount ?? 0)}</dd></>}
            <dt className="mt-5 self-end pb-2 font-semibold">결제 금액</dt><dd className="mt-5 text-[26px] leading-tight font-semibold tracking-[-0.035em] text-[var(--brand)] tabular-nums" data-testid="pay-amount">{formatPrice(pay.amount ?? 0)}</dd>
          </dl>
        </section>
        <section className="pane mt-3 p-5">
          <h2 className="text-[16px]! font-semibold">취소·변경 정책</h2>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{product?.cancellation_policy ?? "상품 상세의 취소·변경 정책을 확인해 주세요."}</p>
        </section>
        <PayForm id={id} />
        <Link href="/me/reservations" className="btn mt-3 w-full" data-testid="pay-later">나중에 결제하기</Link>
      </main>
    </>
  );
}
