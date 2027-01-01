import type { Metadata } from "next";
import Link from "next/link";

import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { hueOf } from "@/config/service-icons";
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
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="my-plans-page">
        <AppBar back="/me" title="내 행사 구성" />
        {plans.length === 0 ? (
          <EmptyPhoto photo="banquet" at="50% 48%" title="예산에 맞는 구성을 만들어 보세요"><Link href="/plan" className="btn btn-1 mt-5">예산으로 구성하기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {plans.map((p) => (
              <li key={p.id}>
                <Link href={`/me/plans/${p.id}`} className="pane flex items-center gap-4 p-4" data-testid="my-plan" data-status={p.status}>
                  <DayMark day={p.event_day} /><span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-3"><span className="text-[17px] leading-tight font-semibold tracking-[-0.03em]">{p.event_type_name}</span><StatusPill tone={p.status === "booked" ? "ok" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></span>
                  <span className="mt-1 block text-[15px] text-muted-foreground">{p.region}</span><span className="mt-1.5 flex flex-wrap gap-1.5">{p.categories.map((c) => <span key={c} className="hue rounded-full px-2.5 py-0.5 text-[14px] font-semibold!" data-hue={hueOf(c)}>{c}</span>)}</span>
                  <span className="mt-2 block text-[18px] font-semibold! text-[var(--brand)]">{formatPrice(p.items.reduce((n, i) => n + i.price, 0))}</span></span><Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
