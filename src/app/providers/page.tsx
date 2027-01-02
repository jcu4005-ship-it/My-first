import type { Metadata } from "next";
import Link from "next/link";

import { Blue } from "@/components/layout/blue";
import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { FindSwitch } from "@/components/layout/find-switch";
import { EventSwitch } from "@/components/layout/event-switch";
import { ServicePicks } from "@/components/layout/service-grid";
import { getCurrentMember } from "@/lib/auth/session";
import { getMyFavorites } from "@/lib/products/public-queries";
import { ExampleMates } from "@/components/providers/example-mates";
import { MateCards } from "@/components/providers/mate-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { PickRow } from "@/components/ui/pick-row";
import { Sheet } from "@/components/ui/sheet";
import { EXAMPLE_MATES } from "@/config/example-mates";
import { homeServicePhoto } from "@/config/mood";
import { HALL } from "@/config/wedding";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { resolveEvent, servicesForEvent } from "@/lib/categories/tree";
import { listMates } from "@/lib/products/mates";
import { isValidIsoDay, kstToday } from "@/lib/products/schedule";
import { withTrip } from "@/lib/trip";

/* 메이트 목록. 기준: docs/design/home (2026-12-31 대표 지시). 날짜·지역·가격은 아래에서 올라오는 판에서 고른다. */
export const instant = false;
export const metadata: Metadata = {
  title: "메이트 찾기",
  description: "사회자·사진작가·축가 가수·플래너 등 사업자 확인을 마친 메이트 프로필을 한눈에 보세요.",
  robots: { index: false },
};

type Search = { event?: string; category?: string; region?: string; day?: string; min?: string; max?: string; sort?: string; guests?: string; page?: string };
const SORTS = [["", "기본 순서"], ["price_asc", "낮은 가격순"], ["price_desc", "높은 가격순"]] as const;
const GUESTS = [100, 150, 200, 250, 300, 400, 500];
const link = (path: string, q: Search) => {
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return s ? `${path}?${s}` : path;
};

/** 고른 조건을 폼 안에 그대로 실어 보낸다 */
const Keep = ({ q }: { q: Search }) => Object.entries(q).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />);

export default async function ProvidersPage({ searchParams }: PageProps<"/providers">) {
  const sp = (await searchParams) as Search;
  const tree = await getCategoryTree();
  const event = resolveEvent(tree, sp.event);
  const services = servicesForEvent(tree, event);
  const current = services.find((s) => s.slug === sp.category);
  const category = current?.slug;
  const region = (BUSINESS_REGIONS as readonly string[]).includes(sp.region ?? "") ? sp.region : undefined;
  const today = kstToday();
  const day = typeof sp.day === "string" && isValidIsoDay(sp.day) && sp.day >= today ? sp.day : undefined;
  const won = (v: unknown) => (typeof v === "string" && /^\d{1,5}$/.test(v.trim()) && Number(v) <= 10_000 ? Number(v) : undefined);
  const min = won(sp.min), max = won(sp.max);
  const sort = sp.sort === "price_asc" || sp.sort === "price_desc" ? sp.sort : undefined;
  const guests = category === HALL ? GUESTS.find((n) => String(n) === sp.guests) : undefined;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const base: Search = { event: event?.slug, category, region, day, min: min?.toString(), max: max?.toString(), sort, guests: guests?.toString() };
  const to = (change: Partial<Search>) => link("/providers", { ...base, ...change });
  const member = await getCurrentMember();
  const active = member?.status === "active";
  const saved = new Set(active ? (await getMyFavorites()).map((f) => f.slug) : []);
  const { items, hasMore } = await listMates({ category, eventType: event?.slug, region, day, sort, guests, page, minPrice: min === undefined ? undefined : min * 10_000, maxPrice: max === undefined ? undefined : max * 10_000 });

  // 조건 때문에 빈 것이 아니라 이 직군에 메이트가 한 명도 없을 때만 예시를 보여 준다
  const narrowed = Boolean(region || day || guests || min !== undefined || max !== undefined);
  const none = items.length === 0 && page === 1 && (!narrowed || (await listMates({ category, eventType: event?.slug })).items.length === 0);
  const names = new Map(services.map((s) => [s.slug, s.name]));
  const priced = min !== undefined || max !== undefined;
  const dayLabel = day ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일` : "날짜";
  const priceLabel = priced ? (min !== undefined && max !== undefined ? `${min}~${max}만원` : min !== undefined ? `${min}만원 이상` : `${max}만원 이하`) : sort ? SORTS.find(([k]) => k === sort)![1] : "가격";

  return (
    <Blue className="cust">
      <SiteHeader pcOnly={Boolean(current)} />
      <main className="flex-1" data-testid="providers-page">
        <div className="mx-auto w-full max-w-6xl px-5 pb-7">
          {current ? (
            <AppBar back={event ? withTrip(`/events/${event.slug}`, { day, region }) : "/"} title={current.name} testId="providers-title">
              {/* 날짜와 지역을 그대로 들고 다른 직군으로 간다 (I2) */}
              <Sheet label="직군 바꾸기" title="다른 직군 보기" testId="service-switch"><ServicePicks on={category} items={services.map((c) => ({ slug: c.slug, name: c.name, href: to({ category: c.slug, min: undefined, max: undefined, sort: undefined, guests: undefined }), photo: homeServicePhoto(c.slug, c.image_path) }))} /></Sheet>
            </AppBar>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 pt-1 pb-3">
                <h1 data-testid="providers-title">메이트 찾기</h1>
                <EventSwitch tree={tree} event={event} href={(s) => to({ event: s })} all={to({ event: undefined })} />
              </div>
              <div data-testid="providers-categories"><ServicePicks rail className="mb-4" testId={(s) => `providers-category-${s}`} items={services.map((c) => ({ slug: c.slug, name: c.name, href: to({ category: c.slug }), photo: homeServicePhoto(c.slug, c.image_path) }))} /></div>
            </>
          )}

          <FindSwitch now="mates" q={base} />
          <div className="browse">
          <div className="filters -mx-5 flex gap-1.5 overflow-x-auto px-5 pt-1 pb-5 [scrollbar-width:none] sm:gap-2" data-testid="providers-filters">
            <Sheet label={dayLabel} title="행사 날짜" testId="filter-day" on={Boolean(day)}>
              <form action="/providers" method="get" className="flex flex-col gap-3 pb-1">
                <Keep q={{ ...base, day: undefined }} />
                <label htmlFor="mate-day" className="text-[14px] text-muted-foreground">이 날짜에 예약할 수 있는 메이트만 보여 드립니다.</label>
                <input id="mate-day" type="date" name="day" required min={today} defaultValue={day ?? ""} className="h-[52px] w-full border border-[#b9b5ae] bg-white px-3.5 text-[16px]" />
                <button type="submit" className="btn btn-1 w-full">날짜 적용하기</button>
                {day && <Link href={to({ day: undefined })} data-trip-clear="day" className="btn w-full">날짜 지우기</Link>}
              </form>
            </Sheet>
            <Sheet label={region ?? "지역"} title="활동 지역" testId="filter-region" on={Boolean(region)}>
              <ul>{[undefined, ...BUSINESS_REGIONS].map((r) => <li key={r ?? "all"}><PickRow clears={r ? undefined : "region"} href={to({ region: r })} on={region === r}>{r ?? "전국"}</PickRow></li>)}</ul>
            </Sheet>
            {category === HALL && (
              <Sheet label={guests ? `하객 ${guests}명` : "하객 수"} title="하객 수" testId="filter-guests" on={Boolean(guests)}>
                <p className="pb-2 text-[14px] break-keep text-muted-foreground">고른 인원을 받을 수 있는 웨딩홀을 그 인원의 예상 총액으로 보여 드립니다.</p>
                <ul>{[undefined, ...GUESTS].map((n) => <li key={n ?? "all"}><PickRow href={to({ guests: n?.toString() })} on={guests === n}>{n ? `${n}명` : "상관없음"}</PickRow></li>)}</ul>
              </Sheet>
            )}
            <Sheet label={priceLabel} title={category === HALL ? "예상 총액" : "가격"} testId="filter-price" on={priced || Boolean(sort)}>
              <form action="/providers" method="get" className="flex flex-col gap-3 pb-1">
                <Keep q={{ ...base, min: undefined, max: undefined, sort: undefined }} />
                <div className="flex items-end gap-2">
                  {([["min", "최소 (만원)", min], ["max", "최대 (만원)", max]] as const).map(([k, l, v]) => (
                    <label key={k} className="min-w-0 flex-1 text-[14px]">{l}<input name={k} inputMode="numeric" pattern="[0-9]*" maxLength={5} defaultValue={v ?? ""} className="mt-1 h-[52px] w-full border border-[#b9b5ae] bg-white px-3.5 text-[16px]" /></label>
                  ))}
                </div>
                <fieldset className="mt-2"><legend className="text-[14px]">보여 주는 순서</legend>
                  <div className="picks mt-1">{SORTS.map(([k, l]) => <label key={k} className="opt"><input type="radio" name="sort" value={k} defaultChecked={(sort ?? "") === k} />{l}</label>)}</div>
                </fieldset>
                <button type="submit" className="btn btn-1 w-full">가격 적용하기</button>
                {(priced || sort) && <Link href={to({ min: undefined, max: undefined, sort: undefined })} className="btn w-full">가격 조건 지우기</Link>}
              </form>
            </Sheet>
          </div>

          <div className="min-w-0">
          {none && event?.slug === "wedding" && (!category || category in EXAMPLE_MATES) ? <ExampleMates category={category} names={names} guests={guests} region={region} min={min === undefined ? undefined : min * 10_000} max={max === undefined ? undefined : max * 10_000} clearRegion={to({ region: undefined })} clearPrice={to({ min: undefined, max: undefined, sort: undefined })} /> : items.length === 0 ? (
            <EmptyPhoto testId="providers-empty" photo="garden" at="0% 50%" title="조건에 맞는 메이트가 아직 없습니다">
              <p className="mt-2 text-sm text-muted-foreground">고른 조건을 바꿔 보세요.</p>
              {(region || day || priced || guests) && <Link href={to({ region: undefined, day: undefined, min: undefined, max: undefined, guests: undefined })} data-trip-clear="all" className="btn mt-4">조건 모두 지우기</Link>}
            </EmptyPhoto>
          ) : <MateCards mates={items} region={region} day={day} saved={saved} loginHref={active ? undefined : `/login?next=${encodeURIComponent(to({ page: page > 1 ? String(page) : undefined }))}`} />}
          {hasMore && <Link href={to({ page: String(page + 1) })} className="btn mt-8 w-full sm:w-auto">다음 메이트 보기</Link>}
          {event && (
            <Link href={`/plan?${new URLSearchParams([["event", event.slug], ...(category && category !== HALL ? [["add", category]] : []), ...(day ? [["day", day]] : []), ...(region ? [["region", region]] : []), ...(day && region ? [] : [["edit", "1"]])])}`} className="pane row mt-10 px-5! py-5" data-testid="list-to-plan">
              <span><span className="block text-[18px] font-semibold!">한 행사로 묶어 보기</span><span className="block text-[16px] text-muted-foreground">고른 날짜와 예산으로 필요한 직군을 함께 구성합니다</span></span><Go />
            </Link>
          )}
          </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
