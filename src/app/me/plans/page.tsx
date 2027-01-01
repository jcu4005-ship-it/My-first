import type { Metadata } from "next";
import Link from "next/link";

import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { planSteps, planSummary } from "@/lib/plans/progress";
import { PLAN_STATUS_LABEL, getMyEventPlans } from "@/lib/plans/queries";
import { getMyReservations } from "@/lib/products/reservations";

export const metadata: Metadata = { title: "내 행사 구성" };
export const instant = false;

export default async function MyPlansPage() {
  await requireActiveMember("/me/plans");
  const [plans, reservations] = await Promise.all([getMyEventPlans(), getMyReservations().catch(() => [])]);
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="my-plans-page">
        <AppBar back="/me" title="내 행사 구성" />
        {plans.length === 0 ? (
          <EmptyPhoto photo="banquet" at="50% 48%" title="예산에 맞는 구성을 만들어 보세요"><Link href="/plan" className="btn btn-1 mt-5">예산으로 구성하기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-2">
            {plans.map((p) => { const steps = p.status === "booked" ? planSteps(p, reservations) : [], sum = planSummary(steps); return (
              <li key={p.id} className="border-b border-border">
                <Link href={`/me/plans/${p.id}`} className="row items-start! gap-4! py-5" data-testid="my-plan" data-status={p.status}>
                  <DayMark day={p.event_day} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3"><span className="text-[20px] leading-tight font-semibold!">{p.event_type_name}</span><StatusPill tone={p.status === "booked" ? "ok" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></span>
                    <span className="mt-1 block text-[16px] break-keep text-muted-foreground">{p.region}, {p.categories.join(", ")}</span>
                    <span className="mt-1 block text-[18px] font-semibold! tabular-nums">{formatPrice(p.items.reduce((n, i) => n + i.price, 0))}</span>
                    {sum && <><span aria-hidden className="stages mt-2.5">{steps.map((s) => <i key={s.slug} data-at={s.status ?? undefined} />)}</span><span className="mt-1.5 block text-[16px] break-keep">{sum}</span></>}
                  </span><Go />
                </Link>
              </li>
            ); })}
          </ul>
        )}
      </main>
    </>
  );
}
