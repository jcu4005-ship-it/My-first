import type { Metadata } from "next";
import Link from "next/link";
import { Search as SearchIcon } from "lucide-react";

import { EventSwitch } from "@/components/layout/event-switch";
import { ScenePhoto } from "@/components/layout/scene-photo";
import { TextTabs } from "@/components/layout/text-tabs";
import { ProviderList } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { sceneOf } from "@/config/mood";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { openEvents, resolveEvent, servicesForEvent } from "@/lib/categories/tree";
import { listPublicProviders } from "@/lib/products/public-queries";

export const instant = false;
export const metadata: Metadata = {
  title: "메이트 찾기",
  description: "사회자·사진작가·축가 가수·플래너 등 사업자 확인을 마친 메이트 프로필을 한눈에 보세요.",
  robots: { index: false },
};

type Search = { event?: string; category?: string; region?: string; page?: string };
function href(base: Search, change: Partial<Search>) {
  const next = { ...base, ...change };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `/providers?${s}` : "/providers";
}

export default async function ProvidersPage({ searchParams }: PageProps<"/providers">) {
  const sp = (await searchParams) as Search;
  const tree = await getCategoryTree();
  const event = resolveEvent(tree, sp.event);
  const events = openEvents(tree);
  const services = servicesForEvent(tree, event);
  const current = services.find((s) => s.slug === sp.category);
  const category = current?.slug;
  const region = (BUSINESS_REGIONS as readonly string[]).includes(sp.region ?? "") ? sp.region : undefined;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const base: Search = { event: event?.slug, category, region };
  const { items, hasMore } = await listPublicProviders({ category, eventType: event?.slug, region, page });

  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="providers-page">
        <div className="relative overflow-hidden pt-8 lg:pt-16">
          <div className="relative mx-auto max-w-6xl px-5 lg:px-6">
            {current ? (
              <div className="relative -mx-5 -mt-8 flex h-[40svh] max-h-[460px] min-h-[260px] flex-col justify-end overflow-hidden bg-[#3a322b] px-5 pb-6 text-white lg:mx-0 lg:-mt-8 lg:px-10" data-testid="providers-photo">
                <ScenePhoto key={current.slug} scene={sceneOf(current.slug, current.image_path)} sizes="(min-width: 1024px) 1100px, 100vw" />
                <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/80 to-transparent to-75%" />
                <div className="relative">
                  {event && <EventSwitch name={event.name} />}
                  <h1 className="text-[34px]! leading-[1.3]! lg:text-[52px]!" data-testid="providers-title">{current.name}</h1>
                </div>
              </div>
            ) : (
              <>
                {event && <EventSwitch name={event.name} />}
                <h1 className="text-[34px]! leading-[1.3]! lg:text-[52px]!" data-testid="providers-title">메이트 찾기</h1>
              </>
            )}
            <p className="mt-3 max-w-md text-[15px] leading-[1.7] break-keep text-muted-foreground">{current?.description || "사업자 확인을 마친 메이트를 작업 사진으로 만나 보세요."}</p>
            <form action="/products" method="get" role="search" className="pill-search mt-6 flex h-[54px] max-w-md items-center border-b border-[#8f887e]">
              {event && <input type="hidden" name="event" value={event.slug} />}
              <input type="search" name="q" maxLength={40} placeholder="어떤 서비스를 찾으시나요?" aria-label="상품·메이트 검색" className="h-full min-w-0 flex-1 text-[15px] placeholder:text-muted-foreground" />
              <button type="submit" aria-label="검색" className="flex size-11 shrink-0 items-center justify-center"><SearchIcon aria-hidden className="size-5" /></button>
            </form>
          </div>
          <nav className="mx-auto mt-10 max-w-6xl" aria-label="분야">
            <div className="mb-3 px-5 lg:px-6">{events.length > 1 && <div className="mb-6"><TextTabs label="행사 유형" testId="providers-events" items={[{ key: "all", href: href(base, { event: undefined, category: undefined, page: undefined }), name: "전체 행사", active: !event }, ...events.map((e) => ({ key: e.slug, href: href(base, { event: e.slug, category: undefined, page: undefined }), name: e.name, active: event?.slug === e.slug }))]} /></div>}<h2>직군</h2></div>
            <div className="px-5 lg:px-6"><TextTabs label="직군" testId="providers-categories" items={[{ key: "all", href: href(base, { category: undefined, page: undefined }), name: "전체 직군", active: !category }, ...services.map((c) => ({ key: c.slug, name: c.name, href: href(base, { category: c.slug, page: undefined }), active: category === c.slug, testId: `providers-category-${c.slug}` }))]} /></div>
          </nav>
        </div>

        <div className="mx-auto w-full max-w-6xl px-5 pt-10 pb-16 lg:px-6 lg:pt-20">
          <form action="/providers" method="get" className="mb-6 flex items-center gap-2" data-testid="providers-region-form">
            {event && <input type="hidden" name="event" value={event.slug} />}
            {category && <input type="hidden" name="category" value={category} />}
            <label htmlFor="provider-region" className="sr-only">지역</label>
            <select id="provider-region" name="region" defaultValue={region ?? ""} className="h-11 w-32 text-[15px]">
              <option value="">전국</option>
              {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button type="submit" className="btn">지역 적용하기</button>
          </form>
          {items.length === 0 ? (
            <div className="border-t border-border pt-5" data-testid="providers-empty">
              <p className="font-semibold">조건에 맞는 메이트가 아직 없어요</p>
              <p className="mt-2 text-sm text-muted-foreground">분야나 지역을 바꿔 보시거나, 행사 조건으로 등록된 상품을 찾아보세요.</p>
              <Link href={event ? `/plan?event=${event.slug}` : "/plan"} className="btn mt-4">예산으로 구성하기</Link>
            </div>
          ) : (
            <ProviderList providers={items} testId="providers-list" />
          )}
          {hasMore && (
            <p className="mt-12"><Link href={href(base, { page: String(page + 1) })} className="btn w-full sm:w-auto">다음 메이트 보기</Link></p>
          )}
          <div className="mt-12 border-t border-border pt-6">
            <p className="text-[15px] text-muted-foreground">가격으로 비교하고 싶다면 상품 목록에서 찾아보세요.</p>
            <Link href={`/products?${new URLSearchParams(Object.entries({ event: event?.slug, category }).filter((e): e is [string, string] => Boolean(e[1])))}`} className="btn mt-3">상품 전체 보기</Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
