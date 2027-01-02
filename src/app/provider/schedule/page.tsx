import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { MatePage } from "@/components/mate/mate-page";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatMonthDay } from "@/lib/format";
import { getMyBookedDays, getMyBookingCapacity, getMyProductDays, getMyProducts } from "@/lib/products/queries";
import { getProviderReservations } from "@/lib/products/reservations";
import { HORIZON_DAYS, addDays, addMonths, clampMonth, kstToday } from "@/lib/products/schedule";
import { getMyProviderProfile } from "@/lib/providers/queries";

import { MateCalendar } from "./mate-calendar";

export const metadata: Metadata = { title: "일정" };
export const instant = false;

/** 전체 일정: 모든 상품의 예약과 열린 날짜를 한 달력에서 보고 한 번에 바꾼다 */
export default async function MateSchedulePage({ searchParams }: PageProps<"/provider/schedule">) {
  const sp = await searchParams;
  const member = await requireActiveMember("/provider/schedule");
  if (!(await getMyProviderProfile(member.id))) redirect("/provider/apply");
  const today = kstToday();
  const month = clampMonth(typeof sp.month === "string" ? sp.month : undefined, today);
  const from = `${month}-01`, to = addDays(`${addMonths(month, 1)}-01`, -1);
  const products = (await getMyProducts()).filter((p) => p.status === "active");
  const [days, booked, capacity, reservations] = await Promise.all([
    Promise.all(products.map((p) => getMyProductDays(p.product_id, from, to))), getMyBookedDays(from, to), getMyBookingCapacity(), getProviderReservations(),
  ]);
  const open: Record<string, number> = {}, requested: Record<string, number> = {};
  // "일부" 표시는 고객에게 공개 중인 상품끼리 비교한다 (작성 중인 상품은 예약을 받지 않는다). 공개 상품이 없으면 전체로 본다
  const live = products.some((p) => p.is_public) ? products.filter((p) => p.is_public) : products;
  for (const d of days.filter((_, i) => live.includes(products[i])).flat()) if (d.state === "open") open[d.day] = (open[d.day] ?? 0) + 1;
  const mine = reservations.filter((r) => (r.status === "accepted" || r.status === "awaiting_payment" || r.status === "requested") && r.event_day >= from && r.event_day <= to).sort((a, b) => a.event_day.localeCompare(b.event_day));
  for (const r of mine) if (r.status !== "accepted") requested[r.event_day] = (requested[r.event_day] ?? 0) + 1;

  return (
    <MatePage testId="mate-schedule-page" className="px-5 pt-[11px] pb-40" wide={products.length > 0}>
      <div className={products.length > 0 ? "lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-16" : undefined}>
      <div>
      {products.length === 0 ? (
        <>
          <h1 className="m-h1">일정</h1>
          <p className="m-body mt-4 text-muted-foreground" data-testid="mate-schedule-empty">상품을 먼저 만들면 예약 받을 날짜를 고를 수 있습니다.</p>
          <Link href="/provider/products" className="btn btn-1 m-btn mt-5">상품 만들기</Link>
        </>
      ) : <MateCalendar key={month} month={month} today={today} last={addDays(today, HORIZON_DAYS)} open={open} products={live.length} requested={requested} booked={booked} capacity={capacity} />}
      </div>
      <div>
      <section className="mt-14 lg:mt-0" data-testid="mate-schedule-list">
        <h2 className="m-h2">{Number(month.slice(5))}월 예약</h2>
        {mine.length === 0 ? <p className="m-body mt-2 text-muted-foreground">이 달에는 예약이 없습니다.</p> : (
          <ul className="mt-3">
            {mine.map((r) => <li key={r.id} className="border-t border-border"><Link href={`/provider/reservations?tab=${r.event_day < today ? "past" : r.status === "requested" ? "requests" : "confirmed"}#r-${r.id}`} className="row py-4" data-status={r.status}><span className="min-w-0 flex-1"><span className="m-body m-strong block">{formatMonthDay(r.event_day)}</span><span className="m-body block break-keep">{r.product_title}, {r.customer_nickname}님</span></span><span className="m-badge shrink-0" data-tone={r.status === "accepted" ? "ok" : "wait"}>{r.status === "accepted" ? "확정" : r.status === "awaiting_payment" ? "결제 대기" : "답변 대기"}</span><Go /></Link></li>)}
          </ul>
        )}
      </section>
      {products.length > 1 && (
        <section className="mt-10">
          <h2 className="m-h2">상품별로 따로 열기</h2>
          <ul className="mt-3">
            {products.map((p) => <li key={p.product_id} className="border-t border-border"><Link href={`/provider/products/${p.product_id}/schedule?month=${month}`} className="row break-keep">{p.published_title || p.open_title || "(제목 없음)"}<Go /></Link></li>)}
          </ul>
        </section>
      )}
      </div>
      </div>
    </MatePage>
  );
}
