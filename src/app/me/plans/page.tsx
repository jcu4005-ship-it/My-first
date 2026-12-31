import type { Metadata } from "next";
import Link from "next/link";

import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { BackLink } from "@/components/layout/back-link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { PLAN_STATUS_LABEL, getMyEventPlans } from "@/lib/plans/queries";

export const metadata: Metadata = { title: "내 행사 구성" };
export const instant = false;

export default async function MyPlansPage() {
  await requireActiveMember("/me/plans");
  const plans = await getMyEventPlans();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="my-plans-page">
        <BackLink href="/me" label="마이페이지" />
        <h1 className="mt-2">내 행사 구성</h1>
        {plans.length === 0 ? (
          <div className="mt-8 border-t border-border py-8">
            <p className="font-semibold">저장한 구성이 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">예산과 필요한 서비스를 고르면 구성을 만들어 드려요.</p>
            <Button asChild variant="outline" className="mt-4"><Link href="/plan">예산으로 구성하기</Link></Button>
          </div>
        ) : (
          <ul className="mt-7 border-b border-border">
            {plans.map((p) => (
              <li key={p.id}>
                <Link href={`/me/plans/${p.id}`} className="row gap-4! border-t border-border py-4" data-testid="my-plan" data-status={p.status}>
                  <DayMark day={p.event_day} /><span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-3"><span className="text-[17px] leading-tight font-semibold tracking-[-0.03em]">{p.event_type_name}</span><StatusPill tone={p.status === "booked" ? "ok" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></span>
                  <span className="mt-1 block text-sm text-muted-foreground">{p.region} · {p.categories.join(", ")}</span>
                  <span className="mt-2 block font-bold">{formatPrice(p.items.reduce((n, i) => n + i.price, 0))}</span></span><Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
