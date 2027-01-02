import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AppBar } from "@/components/layout/app-bar";
import { BookingHead } from "@/components/layout/booking-head";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { getProductThumbs } from "@/lib/products/public-queries";
import { getMyReservations, testPaymentsEnabled } from "@/lib/products/reservations";
import { kstToday } from "@/lib/products/schedule";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { CancelForm } from "./cancel-form";

export const metadata: Metadata = { title: "예약 취소" };
export const instant = false;

/** 확정된 예약 취소: 취소 정책과 예상 환불액을 먼저 보고, 한 번 더 확인한 뒤 바로 취소한다 */
export default async function CancelPage({ params }: PageProps<"/me/reservations/[id]/cancel">) {
  const { id } = await params;
  await requireActiveMember(`/me/reservations/${id}/cancel`);
  const r = (await getMyReservations()).find((x) => x.id === id && x.status === "accepted" && x.event_day >= kstToday());
  if (!r) notFound();
  const supabase = await createSupabaseServerClient();
  const [{ data }, thumbs, payOpen] = await Promise.all([supabase.rpc("my_cancel_terms", { p_id: id }), getProductThumbs([r.product_slug]), testPaymentsEnabled()]);
  const terms = ((data ?? []) as { policy: string; paid_amount: number | null }[])[0];
  const left = Math.round((Date.parse(r.event_day) - Date.parse(kstToday())) / 86_400_000);
  return (
    <>
      <SiteHeader tabBar={false} pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="cancel-page">
        <AppBar back="/me/reservations" title="예약 취소" />
        <BookingHead thumb={thumbs.get(r.product_slug)} title={r.product_title} sub={r.provider_name} day={r.event_day} />
        <section className="pane mt-3 p-5">
          <h2 className="text-[18px]! font-semibold">취소 정책</h2>
          <p className="mt-2 text-[16px] leading-relaxed whitespace-pre-line" data-testid="cancel-policy">{terms?.policy || "메이트가 적은 취소 정책이 없습니다."}</p>
          <p className="mt-2 text-[14px] text-muted-foreground">{left === 0 ? "오늘이 행사일입니다." : `행사까지 ${left}일 남았습니다.`} 예약할 때 안내한 정책입니다.</p>
        </section>
        <section className="pane mt-3 p-5">
          <h2 className="text-[18px]! font-semibold">예상 환불액</h2>
          <p className="mt-2 text-[20px] font-semibold! text-[var(--brand)]" data-testid="cancel-refund">{terms?.paid_amount ? `결제한 금액 ${formatPrice(terms.paid_amount)}` : "결제한 금액 없음"}</p>
          <p className="mt-1 text-[16px] break-keep text-muted-foreground">{terms?.paid_amount ? "환불액은 위 취소 정책에 따라 운영팀이 확인해 알려 드립니다. 지금은 테스트 결제라 실제로 오간 돈은 없습니다." : payOpen ? "아직 결제하지 않아 돌려받을 금액이 없습니다." : "이 사이트에서 결제한 금액이 없어 돌려받을 금액도 없습니다."}</p>
        </section>
        <CancelForm id={id} />
      </main>
    </>
  );
}
