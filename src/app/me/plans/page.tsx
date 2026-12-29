import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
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
        <Link href="/me" className="text-sm text-muted-foreground">← 마이페이지</Link>
        <h1 className="mt-4 font-display">내 행사 구성</h1>
        {plans.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center">
            <p className="font-semibold">저장한 구성이 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">예산과 필요한 서비스를 고르면 구성을 만들어 드려요.</p>
            <Button asChild variant="outline" className="mt-4"><Link href="/plan">행사 구성하기</Link></Button>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-3">
            {plans.map((p) => (
              <li key={p.id}>
                <Link href={`/me/plans/${p.id}`} className="block rounded-xl border bg-white p-4 hover:border-[#193b63]" data-testid="my-plan" data-status={p.status}>
                  <span className="flex items-center justify-between gap-3"><span className="font-semibold">{p.event_type_name} · {formatDate(p.event_day)}</span><StatusPill tone={p.status === "booked" ? "ok" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></span>
                  <span className="mt-1 block text-sm text-muted-foreground">{p.region} · {p.categories.join(", ")}</span>
                  <span className="mt-2 block font-bold">{formatPrice(p.items.reduce((n, i) => n + i.price, 0))}</span>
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
