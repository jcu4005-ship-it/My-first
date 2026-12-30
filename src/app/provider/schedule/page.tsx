import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DayMark } from "@/components/layout/day-mark";
import { MateHeader } from "@/components/mate/mate-header";
import { SiteFooter } from "@/components/site-footer";
import { requireActiveMember } from "@/lib/auth/guards";
import { getMyBookedDays, getMyBookingCapacity, getMyProductDays, getMyProducts } from "@/lib/products/queries";
import { RESERVATION_STATUS_LABEL, getProviderReservations } from "@/lib/products/reservations";
import { HORIZON_DAYS, addDays, addMonths, clampMonth, kstToday } from "@/lib/products/schedule";
import { getMyProviderProfile } from "@/lib/providers/queries";

import { ScheduleForm } from "../products/[id]/schedule/schedule-form";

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

  const open: Record<string, number> = {};
  const states: Record<string, "open" | "closed"> = {};
  for (const d of days.flat()) {
    if (d.state === "open") { open[d.day] = (open[d.day] ?? 0) + 1; states[d.day] = "open"; }
    else states[d.day] ??= "closed";
  }
  const partial = Object.keys(open).filter((d) => open[d] < products.length);
  const mine = reservations.filter((r) => (r.status === "accepted" || r.status === "requested") && r.event_day >= from && r.event_day <= to).sort((a, b) => a.event_day.localeCompare(b.event_day));
  const requested: Record<string, number> = {};
  for (const r of mine) if (r.status === "requested") requested[r.event_day] = (requested[r.event_day] ?? 0) + 1;
  const [year, m] = month.split("-");

  return (
    <>
      <MateHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-14 lg:py-12" data-testid="mate-schedule-page">
        <section>
          <h1>일정</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">날짜를 고르고 열기를 누르면 내 모든 상품에 한 번에 적용돼요. 확정은 하루 {capacity}건까지예요. <Link href="/provider/profile#capacity" className="inline-flex min-h-11 items-center underline underline-offset-4">바꾸기</Link></p>
          <nav className="mt-4 mb-2 flex items-center justify-between" aria-label="달 이동">
            {month > today.slice(0, 7) ? <Link href={`?month=${addMonths(month, -1)}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">이전 달</Link> : <span className="w-12" />}
            <h2 data-testid="schedule-month">{year}년 {Number(m)}월</h2>
            {month < addMonths(today.slice(0, 7), 12) ? <Link href={`?month=${addMonths(month, 1)}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">다음 달</Link> : <span className="w-12" />}
          </nav>
          {products.length === 0 ? (
            <p className="border-y py-6 text-[15px] text-muted-foreground" data-testid="mate-schedule-empty">상품을 먼저 만들면 날짜를 열 수 있어요. <Link href="/provider/products" className="underline underline-offset-4">상품 만들기</Link></p>
          ) : <ScheduleForm key={month} month={month} today={today} last={addDays(today, HORIZON_DAYS)} states={states} partial={partial} requested={requested} booked={booked} capacity={capacity} />}
        </section>

        <div>
          <section className="mt-12 lg:mt-0" data-testid="mate-schedule-list">
            <h2>{Number(m)}월 예약</h2>
            {mine.length === 0 ? <p className="mt-3 text-[15px] text-muted-foreground">이 달에는 예약이 없어요.</p> : (
              <ul className="mt-3">
                {mine.map((r) => <li key={r.id} className="border-t"><Link href={`/provider/reservations#r-${r.id}`} className="flex items-center gap-4 py-4" data-status={r.status}><DayMark day={r.event_day} /><span className="min-w-0 flex-1"><span className="block text-[16px] break-keep">{r.product_title}</span><span className="block text-[14px] text-muted-foreground">{r.customer_nickname} 고객님 · {RESERVATION_STATUS_LABEL[r.status]}</span></span></Link></li>)}
              </ul>
            )}
          </section>
          {products.length > 1 && (
            <section className="mt-12">
              <h2>상품별로 따로 열기</h2>
              <ul className="mt-3 border-b">
                {products.map((p) => <li key={p.product_id} className="border-t"><Link href={`/provider/products/${p.product_id}/schedule?month=${month}`} className="flex min-h-[52px] items-center text-[15px] break-keep">{p.published_title || p.open_title || "(제목 없음)"}</Link></li>)}
              </ul>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
