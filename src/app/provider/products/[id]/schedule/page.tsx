import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/layout/back-link";
import { MatePage } from "@/components/mate/mate-page";
import { MonthNav } from "@/components/mate/month-nav";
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
  const suspended = product.status === "suspended";

  return (
    <MatePage testId="provider-schedule-page" className="px-5 pt-[11px]">
        <BackLink href={`/provider/products/${id}`} label="상품 관리" />
        <h1 className="m-h1 mt-1">예약 가능 날짜</h1>
        <p className="m-body break-keep">{product.published_title || product.open_title || "새 상품"}</p>
        <p className="m-note mt-3">이 상품의 날짜만 바뀝니다.</p>
        <details className="mt-3">
          <summary className="btn m-btn" data-testid="schedule-capacity-open">하루 예약 수 바꾸기</summary>
          <p className="m-note mt-3" data-testid="schedule-capacity">지금은 하루 {capacity}건까지 확정할 수 있습니다. 다 찬 날은 모든 상품에서 자동으로 마감됩니다.</p>
          <Link href="/provider/profile#capacity" className="ulink mt-2 inline-flex min-h-11 items-center">내 소개에서 바꾸기</Link>
        </details>

        {suspended ? (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="schedule-suspended">운영팀이 판매를 중지한 상품이라 날짜를 바꿀 수 없습니다.</p>
        ) : (
          <section className="mt-7">
            <MonthNav month={month} today={today} />
            <ScheduleForm productId={id} month={month} today={today} last={last} states={states} booked={booked} capacity={capacity} />
          </section>
        )}
    </MatePage>
  );
}
