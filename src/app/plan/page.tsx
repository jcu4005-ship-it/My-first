import type { Metadata } from "next";
import Link from "next/link";

import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getCurrentMember } from "@/lib/auth/session";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { openEvents, resolveEvent, servicesForEvent } from "@/lib/categories/tree";
import { PLAN_MAX_CATEGORIES, parsePlanInput } from "@/lib/plans/input";
import { listPlanCandidates } from "@/lib/plans/queries";
import { kstToday } from "@/lib/products/schedule";

import { PlanBuilder } from "./plan-builder";

/* 예산으로 구성하기: 날짜와 지역을 먼저 받고(1), 예산·직군·결과는 한 화면(2)에 둔다. */
export const instant = false;
export const metadata: Metadata = {
  title: "예산으로 구성하기",
  description: "날짜와 지역, 예산을 정하면 등록된 메이트의 가격으로 구성안을 보여 드립니다.",
  robots: { index: false },
};

const DEFAULT_BUDGET = 5_000_000;
const POPULAR = ["photographer", "emcee", "singer", "makeup", "florist"]; // 처음에 골라 둘 직군 (행사에 없으면 앞에서부터)

export default async function PlanPage({ searchParams }: PageProps<"/plan">) {
  const sp = await searchParams;
  const [member, tree] = await Promise.all([getCurrentMember(), getCategoryTree()]);
  const eventTypes = openEvents(tree);
  const event = resolveEvent(tree, typeof sp.event === "string" ? sp.event : undefined) ?? eventTypes[0];
  const services = servicesForEvent(tree, event); // 고른 행사에 필요한 직군만
  const slugs = services.map((c) => c.slug);
  const today = kstToday();
  const undecided = sp.budget === "none";
  const asked = [sp.c ?? []].flat().filter((c) => slugs.includes(c));
  const popular = POPULAR.filter((c) => slugs.includes(c));
  const picked = (asked.length > 0 ? asked : popular.length > 0 ? popular : slugs).slice(0, PLAN_MAX_CATEGORIES);
  const { input, errors } = parsePlanInput({ ...sp, event: event?.slug, c: picked, budget: undecided ? "" : sp.budget }, { eventTypes: eventTypes.map((e) => e.slug), categories: slugs }, today);
  const started = sp.day !== undefined || sp.region !== undefined;
  const ready = started && sp.edit === undefined && errors.length === 0;

  if (ready) {
    const candidates = await listPlanCandidates({ ...input, categories: slugs });
    return (
      <Blue className="look [&_footer]:mt-0">
        <SiteHeader />
        <main className="flex-1" data-testid="plan-page">
          <h1 className="sr-only">예산으로 구성하기</h1>
          <PlanBuilder key={`${input.eventType}|${input.day}|${input.region}`} input={{ ...input, budget: input.budget ?? (undecided ? null : DEFAULT_BUDGET) }} services={services.map(({ slug, name }) => ({ slug, name }))} candidates={candidates} loggedIn={member?.status === "active"} />
        </main>
        <SiteFooter />
      </Blue>
    );
  }

  return (
    <Blue className="look [&_footer]:mt-0">
      <SiteHeader />
      <main className="flex-1" data-testid="plan-page">
        <div className="mx-auto w-full max-w-xl px-6 pt-10 pb-20 lg:pt-24">
          <h1 className="text-[30px]! leading-[1.5]! lg:text-[42px]!">언제, 어디에서<br />하시나요</h1>
          {eventTypes.length > 1 && (
            <ul className="mt-6 flex flex-wrap gap-x-6" aria-label="행사 종류">
              {eventTypes.map((e) => <li key={e.slug}><Link href={`/plan?event=${e.slug}`} aria-current={event?.slug === e.slug ? "true" : undefined} className="inline-flex min-h-11 items-center text-[16px] text-muted-foreground aria-[current]:text-foreground" data-testid="plan-event">{e.name}</Link></li>)}
            </ul>
          )}
          <form action="/plan" method="get" className="mt-10 flex flex-col gap-8" data-testid="plan-form">
            {event && <input type="hidden" name="event" value={event.slug} />}
            {asked.slice(0, PLAN_MAX_CATEGORIES).map((c) => <input key={c} type="hidden" name="c" value={c} />)}
            {typeof sp.budget === "string" && <input type="hidden" name="budget" value={sp.budget} />}
            <div>
              <label htmlFor="plan-day" className="text-[14px] text-muted-foreground">행사 날짜</label>
              <input id="plan-day" type="date" name="day" min={today} defaultValue={input.day} required className="mt-1 h-13 w-full appearance-none text-[18px]" />
            </div>
            <div>
              <label htmlFor="plan-region" className="text-[14px] text-muted-foreground">지역</label>
              <select id="plan-region" name="region" defaultValue={input.region} required className="mt-1 h-13 w-full text-[18px]">
                <option value="">선택해 주세요</option>
                {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            {started && errors.length > 0 && <ul className="text-[15px] text-destructive" role="alert" data-testid="plan-errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
            <Button type="submit" size="lg" className="mt-2 w-full" data-testid="plan-submit">다음</Button>
          </form>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
