import type { Metadata } from "next";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getCurrentMember } from "@/lib/auth/session";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { composePlans } from "@/lib/plans/compose";
import { PLAN_STYLES, parsePlanInput } from "@/lib/plans/input";
import { listPlanCandidates } from "@/lib/plans/queries";
import { listEventTypes } from "@/lib/products/queries";
import { kstToday } from "@/lib/products/schedule";
import { getProviderCategories } from "@/lib/providers/queries";

import { BudgetField } from "./budget-field";
import { PlanBuilder } from "./plan-builder";

export const instant = false;
export const metadata: Metadata = {
  title: "행사 맞춤 구성",
  description: "예산과 날짜, 필요한 서비스를 고르면 등록된 전문가 상품으로 구성을 만들어 드려요.",
  robots: { index: false },
};

const chip = "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-white px-4 text-sm has-[:checked]:border-[#1b2636] has-[:checked]:bg-[#1b2636] has-[:checked]:font-semibold has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1b2636] has-[:focus-visible]:ring-offset-2";

export default async function PlanPage({ searchParams }: PageProps<"/plan">) {
  const sp = await searchParams;
  const [member, eventTypes, categories] = await Promise.all([getCurrentMember(), listEventTypes(), getProviderCategories()]);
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
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12" data-testid="plan-page">
        <h1 className="font-display">행사 맞춤 구성</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">필요한 서비스와 예산을 고르면, 그날 예약할 수 있는 전문가 상품으로 구성을 만들어 드려요. 마음에 드는 상품으로 바꿔 담을 수도 있어요.</p>

        <ol className="mt-7 grid max-w-md grid-cols-3 text-center text-[13px]" aria-label="진행 단계">
          {["조건 입력", "구성 고르기", "예약하기"].map((t, i) => {
            const on = i === (ready && combos.length > 0 ? 1 : 0);
            return <li key={t} aria-current={on ? "step" : undefined} className="relative flex flex-col items-center gap-1.5">{i > 0 && <span aria-hidden className="absolute top-3.5 right-[calc(50%+20px)] left-[calc(-50%+20px)] h-px bg-border" />}<span className={`relative flex size-7 items-center justify-center rounded-full text-[13px] font-semibold ${on ? "bg-[#1b2636] text-white" : "bg-[#e9dfd8] text-[#4d4a44]"}`}>{i + 1}</span><span className={on ? "font-semibold" : "text-muted-foreground"}>{t}</span></li>;
          })}
        </ol>

        <form action="/plan" method="get" className="mt-7 flex flex-col gap-7" data-testid="plan-form">
          <fieldset>
            <legend className="text-[15px] font-semibold">어떤 행사인가요?</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {eventTypes.map((e) => (
                <label key={e.slug} className={chip}><input type="radio" name="event" value={e.slug} defaultChecked={(input.eventType || "wedding") === e.slug} className="sr-only" />{e.name}</label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-[15px] font-semibold">필요한 서비스 <span className="font-normal text-muted-foreground">(1~5개)</span></legend>
            <div className="mt-3 flex flex-wrap gap-2" data-testid="plan-categories">
              {categories.map((c) => (
                <label key={c.slug} className={chip}><input type="checkbox" name="c" value={c.slug} defaultChecked={input.categories.includes(c.slug)} className="sr-only" />{c.name}</label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-5 sm:grid-cols-3">
            <div>
              <label htmlFor="plan-day" className="text-[15px] font-semibold">행사 날짜</label>
              <input id="plan-day" type="date" name="day" min={today} defaultValue={input.day} required className="mt-2 h-12 w-full border px-3 text-[15px]" />
            </div>
            <div>
              <label htmlFor="plan-region" className="text-[15px] font-semibold">지역</label>
              <select id="plan-region" name="region" defaultValue={input.region} required className="mt-2 h-12 w-full border px-3 text-[15px]">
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
                <label key={s} className={chip}><input type="checkbox" name="style" value={s} defaultChecked={input.styles.includes(s)} className="sr-only" />{s}</label>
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
      </main>
      <SiteFooter />
    </>
  );
}
