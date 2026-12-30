import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { MateHeader } from "@/components/mate/mate-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getMyBookedDays, getMyBookingCapacity, getMyProductDays, getMyProducts } from "@/lib/products/queries";
import { HORIZON_DAYS, addDays, addMonths, clampMonth, kstToday } from "@/lib/products/schedule";

import { ScheduleForm } from "./schedule-form";

export const metadata: Metadata = { title: "예약 가능 날짜" };
export const instant = false;

export default async function ProductSchedulePage({ params, searchParams }: PageProps<"/provider/products/[id]/schedule">) {
  const { id } = await params;
  const sp = await searchParams;
  await requireActiveMember(`/provider/products/${id}/schedule`);
  const product = (await getMyProducts()).find((p) => p.product_id === id);
  if (!product) notFound();

  const today = kstToday();
  const last = addDays(today, HORIZON_DAYS);
  const month = clampMonth(typeof sp.month === "string" ? sp.month : undefined, today);
  const monthEnd = addDays(`${addMonths(month, 1)}-01`, -1);
  const [days, booked, capacity] = await Promise.all([getMyProductDays(id, `${month}-01`, monthEnd), getMyBookedDays(`${month}-01`, monthEnd), getMyBookingCapacity()]);
  const states = Object.fromEntries(days.map((d) => [d.day, d.state])) as Record<string, "open" | "closed">;
  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);
  const [year, m] = month.split("-");
  const suspended = product.status === "suspended";

  return (
    <>
      <MateHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-schedule-page">
        <Link href={`/provider/products/${id}`} className="text-sm text-muted-foreground">← 상품 관리</Link>
        <h1 className="mt-4">예약 가능 날짜</h1>
        <p className="mt-2 text-sm text-muted-foreground">{product.published_title || product.open_title || "새 상품"}</p>
        <p className="mt-4 text-sm leading-relaxed">
          예약을 받을 수 있는 날을 <b>열림</b>으로 표시해요. 표시하지 않은 날과 <b>닫힘</b>인 날은 고객에게 보이지 않아요.
          공개 중인 상품만 고객에게 날짜가 보여요.
        </p>
        <p className="mt-3 text-sm leading-relaxed" data-testid="schedule-capacity">
          지금은 하루 <b>{capacity}건</b>까지 확정할 수 있어요. 확정 예약이 다 찬 날은 모든 상품에서 자동으로 <b>마감</b>돼요.{" "}
          <Link href="/provider/profile#capacity" className="underline underline-offset-4">하루 예약 가능 수 바꾸기</Link>
        </p>

        {suspended ? (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="schedule-suspended">운영팀이 판매를 중지한 상품이라 날짜를 바꿀 수 없어요.</p>
        ) : (
          <section className="mt-8">
            <nav className="mb-4 flex items-center justify-between" aria-label="달 이동">
              {month > today.slice(0, 7) ? <Link href={`?month=${prev}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">← 이전 달</Link> : <span />}
              <h2 className="text-lg font-semibold" data-testid="schedule-month">{year}년 {Number(m)}월</h2>
              {month < addMonths(today.slice(0, 7), 12) ? <Link href={`?month=${next}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">다음 달 →</Link> : <span />}
            </nav>
            <ScheduleForm productId={id} month={month} today={today} last={last} states={states} booked={booked} capacity={capacity} />
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
