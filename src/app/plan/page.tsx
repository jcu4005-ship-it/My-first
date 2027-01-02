import type { Metadata } from "next";
import Link from "next/link";

import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { PhotoTop } from "@/components/layout/photo-top";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getCurrentMember } from "@/lib/auth/session";
import { hallExcluded, hallIncludes } from "@/config/wedding";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { openEvents, resolveEvent, servicesForEvent } from "@/lib/categories/tree";
import { PLAN_MAX_CATEGORIES, parsePlanInput } from "@/lib/plans/input";
import { listPlanCandidates } from "@/lib/plans/queries";
import { kstToday } from "@/lib/products/schedule";
import { withTrip } from "@/lib/trip";

import { HallQuestion } from "./hall-question";
import { homeServicePhoto } from "@/config/mood";

import { listPublicProducts } from "@/lib/products/public-queries";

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
  const needed = servicesForEvent(tree, event); // 고른 행사에 필요한 직군만
  const allSlugs = needed.map((c) => c.slug);
  const included = hallIncludes(allSlugs);
  const excluded = hallExcluded(sp.hall, sp.inc, allSlugs); // 예식장을 정했으면 웨딩홀과 포함 항목은 추천·예산에서 뺀다
  const services = needed.filter((c) => !excluded.includes(c.slug));
  const slugs = services.map((c) => c.slug);
  const today = kstToday();
  const undecided = sp.budget === "none";
  const popular = POPULAR.filter((c) => slugs.includes(c));
  // add: 목록이나 상품 상세에서 온 직군. 그 직군을 맨 앞에 두고 나머지는 많이 찾는 직군으로 채운다
  const add = [sp.add ?? []].flat().filter((c) => slugs.includes(c));
  const pins = [sp.pin ?? []].flat().filter((s) => /^[a-z0-9-]{1,80}$/.test(s)).slice(0, PLAN_MAX_CATEGORIES);
  const asked = add.length > 0 ? [...new Set([...add, ...popular])] : [sp.c ?? []].flat().filter((c) => slugs.includes(c));
  const picked = (asked.length > 0 ? asked : popular.length > 0 ? popular : slugs).slice(0, PLAN_MAX_CATEGORIES);
  const { input, errors } = parsePlanInput({ ...sp, event: event?.slug, c: picked, budget: undecided ? "" : sp.budget }, { eventTypes: eventTypes.map((e) => e.slug), categories: slugs }, today);
  const started = sp.day !== undefined || sp.region !== undefined;
  const ready = started && sp.edit === undefined && errors.length === 0;

  // 공개된 상품이 하나도 없으면 다 입력하기 전에 먼저 알린다 (L2)
  const recruiting = (await listPublicProducts({ eventType: event?.slug, sort: "recent", page: 1, size: 1 })).items.length === 0;

  if (ready) {
    // 이미 포함된 직군까지 묶어 파는 팀 상품도 빼려고 전체 직군으로 찾은 뒤 거른다
    const candidates = (await listPlanCandidates({ ...input, categories: allSlugs })).filter((c) => !c.covers.some((s) => excluded.includes(s)));
    // 비어 있는 직군은 이유를 나눠 알린다 (J2): 이 지역에 메이트가 있으면 날짜가 찬 것이고, 없으면 지역의 문제다
    const missing = services.filter((c) => !candidates.some((x) => x.covers.includes(c.slug))).map((c) => c.slug);
    const busy = (await Promise.all(missing.map(async (c) => ((await listPublicProducts({ category: c, eventType: input.eventType, region: input.region, sort: "recent", page: 1, size: 1 })).items.length > 0 ? c : null)))).filter((c) => c !== null);
    return (
      <Blue className="[&_footer]:mt-0">
        <SiteHeader />
        <main className="flex-1 overflow-x-clip" data-testid="plan-page">
          <h1 className="sr-only">예산으로 구성하기</h1>
          <PlanBuilder key={`${input.eventType}|${input.day}|${input.region}|${excluded.join()}|${pins.join()}`} input={{ ...input, budget: input.budget ?? (undecided ? null : DEFAULT_BUDGET) }} services={services.map(({ slug, name, image_path }) => ({ slug, name, photo: homeServicePhoto(slug, image_path) }))} excluded={needed.filter((c) => excluded.includes(c.slug)).map(({ slug, name }) => ({ slug, name }))} hall={sp.hall === "yes" || sp.hall === "no" ? sp.hall : ""} candidates={candidates} busy={busy} recruiting={recruiting} pinned={pins} loggedIn={member?.status === "active"} />
        </main>
        <SiteFooter />
      </Blue>
    );
  }

  return (
    <Blue className="[&_footer]:mt-0">
      <main className="flex-1 overflow-x-clip" data-testid="plan-page">
        <PhotoTop photo="table" at="50% 14%" title="예산으로 구성하기" sub="예산에 맞는 메이트를 골라 드립니다" />
        <div className="mx-auto w-full max-w-xl px-5 pb-12">
          {eventTypes.length > 1 && (
            <ul className="tabs mt-6" aria-label="행사 종류">
              {eventTypes.map((e) => <li key={e.slug}><Link href={withTrip(`/plan?event=${e.slug}&edit=1`, { day: input.day || undefined, region: input.region || undefined })} aria-current={event?.slug === e.slug ? "true" : undefined} className="tab" data-testid="plan-event">{e.name}</Link></li>)}
            </ul>
          )}
          {recruiting && <section className="pane mt-6 p-5" data-testid="plan-recruiting">
            <h2>아직 메이트를 모집하고 있습니다</h2>
            <p className="mt-2 text-[16px] leading-[1.6] break-keep">지금은 추천할 수 있는 상품이 없습니다. 메이트가 상품을 올리면 날짜와 예산에 맞춰 구성해 드립니다.</p>
            <Link href={`/providers?event=${event?.slug}`} className="btn mt-4 w-full">직군과 예시 먼저 보기</Link>
          </section>}
          <form action="/plan" method="get" className="mt-7 flex flex-col gap-6" data-testid="plan-form">
            {event && <input type="hidden" name="event" value={event.slug} />}
            {asked.slice(0, PLAN_MAX_CATEGORIES).map((c) => <input key={c} type="hidden" name="c" value={c} />)}
            {pins.map((s) => <input key={s} type="hidden" name="pin" value={s} />)}
            {pins.length > 0 && <p className="border-l-[3px] border-[var(--brand)] pl-3 text-[16px] leading-[1.6] break-keep" data-testid="plan-pinned">고른 상품을 정해 두고 나머지 직군을 맞춥니다.</p>}
            {typeof sp.budget === "string" && <input type="hidden" name="budget" value={sp.budget} />}
            {included.length > 0 && <HallQuestion items={included.map((x) => ({ ...x, photo: homeServicePhoto(x.slug, tree.services.find((n) => n.slug === x.slug)?.image_path) }))} hall={sp.hall === "yes" || sp.hall === "no" ? sp.hall : ""} included={excluded} />}
            <div>
              <label htmlFor="plan-day" className="text-[16px] font-semibold">행사 날짜</label>
              <input key={input.day} id="plan-day" type="date" name="day" min={today} defaultValue={input.day} required className="mt-1.5 w-full" />
            </div>
            <div>
              <label htmlFor="plan-region" className="text-[16px] font-semibold">지역</label>
              <select key={input.region} id="plan-region" name="region" defaultValue={input.region} required className="mt-1.5 w-full">
                <option value="">선택해 주세요</option>
                {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            {started && sp.edit === undefined && errors.length > 0 && <ul className="text-[16px] text-destructive" role="alert" data-testid="plan-errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
            <Button type="submit" className="mt-2 w-full" data-testid="plan-submit">다음</Button>
          </form>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
