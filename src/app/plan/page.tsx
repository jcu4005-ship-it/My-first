import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { mood } from "@/config/mood";
import { ServiceChecks } from "@/components/forms/category-checks";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getCurrentMember } from "@/lib/auth/session";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { groupCategories, openEvents, resolveEvent, servicesForEvent } from "@/lib/categories/tree";
import { composePlans } from "@/lib/plans/compose";
import { PLAN_STYLES, parsePlanInput } from "@/lib/plans/input";
import { listPlanCandidates } from "@/lib/plans/queries";
import { kstToday } from "@/lib/products/schedule";

import { BudgetField } from "./budget-field";
import { PlanBuilder } from "./plan-builder";

export const instant = false;
export const metadata: Metadata = {
  title: "행사 맞춤 구성",
  description: "예산과 날짜, 필요한 서비스를 고르면 등록된 메이트 상품으로 구성을 만들어 드려요.",
  robots: { index: false },
};

const word = "inline-flex min-h-11 cursor-pointer items-center rounded-full bg-white px-5 text-[15px] hover:bg-[#f3e6e0] has-[:checked]:bg-[#1c1512] has-[:checked]:font-medium has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#1c1512]";

export default async function PlanPage({ searchParams }: PageProps<"/plan">) {
  const sp = await searchParams;
  const [member, tree] = await Promise.all([getCurrentMember(), getCategoryTree()]);
  const events = groupCategories(tree.events, ["open", "coming_soon"]).flatMap((g) => [g, ...g.children.filter((c) => c.status === "open")]);
  const eventTypes = openEvents(tree);
  const event = resolveEvent(tree, typeof sp.event === "string" ? sp.event : undefined) ?? eventTypes[0];
  const categories = servicesForEvent(tree, event); // 고른 행사에 필요한 직군만
  const today = kstToday();
  const { input, errors, submitted } = parsePlanInput(sp, { eventTypes: eventTypes.map((e) => e.slug), categories: categories.map((c) => c.slug) }, today);
  const ready = submitted && errors.length === 0;
  const candidates = ready ? await listPlanCandidates(input) : [];
  const { combos, missing } = ready ? composePlans(candidates, input.categories, input.budget) : { combos: [], missing: [] };
  const nameOf = Object.fromEntries(categories.map((c) => [c.slug, c.name]));
  const query = new URLSearchParams([["event", input.eventType], ["day", input.day], ["region", input.region], ...input.categories.map((c) => ["c", c]), ...input.styles.map((s) => ["style", s]), ...(input.budget ? [["budget", String(input.budget / 10_000)]] : [])] as [string, string][]).toString();

  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="plan-page">
        <section className="relative overflow-hidden bg-[#f8f3f1]">
          <Image src={mood("magnolia")} alt="" width={920} height={848} priority className="absolute top-0 right-0 h-full w-auto max-w-none object-cover [mask-image:linear-gradient(to_right,transparent,#000_45%)]" />
          <div className="relative mx-auto max-w-5xl px-5 pt-10 pb-16 lg:px-6 lg:pt-20 lg:pb-24">
            <h1 className="text-[34px]! leading-[1.3]! lg:text-[52px]!">행사 맞춤 구성</h1>
            <p className="mt-2 max-w-[300px] text-[15px] leading-[1.7] break-keep lg:max-w-md">조건을 고르면 그날 예약할 수 있는 메이트로 구성을 만들어 드려요. 마음에 드는 사람으로 바꿀 수도 있어요.</p>
          </div>
        </section>
        <div className="relative mx-auto -mt-7 w-full max-w-5xl rounded-t-[28px] bg-background px-5 pb-16 lg:mt-0 lg:px-6">
        <form action="/plan" method="get" className="flex flex-col gap-9 pt-9" data-testid="plan-form">
          <fieldset>
            <legend className="text-[15px] font-semibold">어떤 행사인가요?</legend>
            {event && <input type="hidden" name="event" value={event.slug} />}
            <div className="mt-3 flex flex-wrap gap-2">
              {events.map((e) => e.status !== "open" ? (
                <span key={e.slug} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#f1e8e3] px-5 text-[15px] text-[#6f625c]" data-testid="plan-event-soon">{e.name}<span className="text-[13px]">준비 중</span></span>
              ) : (
                <Link key={e.slug} href={`/plan?event=${e.slug}`} aria-current={event?.slug === e.slug ? "true" : undefined} className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-[15px] hover:bg-[#f3e6e0] aria-[current]:bg-[#1c1512] aria-[current]:font-medium aria-[current]:text-white" data-testid="plan-event">{e.name}</Link>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-[15px] font-semibold">필요한 서비스 <span className="font-normal text-muted-foreground">(1~5개)</span></legend>
            <div className="mt-3"><ServiceChecks name="c" services={categories} selected={input.categories} testId="plan-categories" /></div>
          </fieldset>
          <div className="grid gap-8 sm:grid-cols-3">
            <div>
              <label htmlFor="plan-day" className="text-[15px] font-semibold">행사 날짜</label>
              <input id="plan-day" type="date" name="day" min={today} defaultValue={input.day} required className="mt-2 h-13 w-full border text-[16px]" />
            </div>
            <div>
              <label htmlFor="plan-region" className="text-[15px] font-semibold">지역</label>
              <select id="plan-region" name="region" defaultValue={input.region} required className="mt-2 h-13 w-full border text-[16px]">
                <option value="">선택해 주세요</option>
                {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <BudgetField defaultValue={input.budget ? input.budget / 10_000 : ""} />
          </div>
          <fieldset>
            <legend className="text-[15px] font-semibold">원하는 분위기 <span className="font-normal text-muted-foreground">(선택)</span></legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {PLAN_STYLES.map((s) => (
                <label key={s} className={word}><input type="checkbox" name="style" value={s} defaultChecked={input.styles.includes(s)} className="sr-only" />{s}</label>
              ))}
            </div>
          </fieldset>
          {errors.length > 0 && <ul className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert" data-testid="plan-errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          <Button type="submit" size="lg" className="w-full sm:w-auto sm:self-start" data-testid="plan-submit">{ready ? "다시 구성하기" : "구성 보기"}</Button>
        </form>

        {ready && missing.length > 0 && (
          <p className="mt-10 rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="plan-missing">
            {missing.map((m) => nameOf[m] ?? m).join(", ")}: 이 날짜와 지역에 예약할 수 있는 상품이 아직 없어요.{combos.length > 0 ? " 나머지 서비스로 구성했어요." : " 날짜나 지역을 바꿔 보세요."}
          </p>
        )}
        {ready && combos.length > 0 && (
          <PlanBuilder key={query} input={input} query={query} combos={combos} candidates={candidates} categoryNames={nameOf} missing={missing} loggedIn={member?.status === "active"} />
        )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
