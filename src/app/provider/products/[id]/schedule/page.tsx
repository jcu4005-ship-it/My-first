import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/mate/back-link";
import { Chevron } from "@/components/mate/icons";
import { MatePage } from "@/components/mate/mate-page";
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
    <MatePage testId="provider-schedule-page" className="px-5 pt-[11px]">
        <BackLink href={`/provider/products/${id}`} label="상품 관리" />
        <h1 className="m-h1 mt-1">예약 가능 날짜</h1>
        <p className="m-body break-keep">{product.published_title || product.open_title || "새 상품"}</p>
        <p className="m-note mt-3">이 상품의 날짜만 따로 바꿔요. 받는 날로 표시한 날만, 공개 중인 상품일 때 고객에게 보여요.</p>
        <p className="m-note mt-1" data-testid="schedule-capacity">지금은 하루 {capacity}건까지 확정할 수 있고, 다 찬 날은 모든 상품에서 자동으로 마감돼요. <Link href="/provider/profile#capacity" className="underline underline-offset-4">하루 예약 가능 수 바꾸기</Link></p>

        {suspended ? (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="schedule-suspended">운영팀이 판매를 중지한 상품이라 날짜를 바꿀 수 없어요.</p>
        ) : (
          <section className="mt-5">
            <nav className="flex items-center justify-between" aria-label="달 이동">
              {month > today.slice(0, 7) ? <Link href={`?month=${prev}`} aria-label="이전 달" className="-ml-[9px] flex size-11 items-center justify-center"><Chevron to="prev" /></Link> : <span className="size-11" />}
              <h2 className="m-h2" data-testid="schedule-month">{year}년 {Number(m)}월</h2>
              {month < addMonths(today.slice(0, 7), 12) ? <Link href={`?month=${next}`} aria-label="다음 달" className="-mr-[9px] flex size-11 items-center justify-center"><Chevron to="next" /></Link> : <span className="size-11" />}
            </nav>
            <ScheduleForm productId={id} month={month} today={today} last={last} states={states} booked={booked} capacity={capacity} />
          </section>
        )}
    </MatePage>
  );
}
