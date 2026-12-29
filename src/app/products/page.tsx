import type { Metadata } from "next";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { Scene } from "@/components/media/scene";
import { ProductCard } from "@/components/products/product-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { listEventTypes } from "@/lib/products/queries";
import { listPublicProducts, type ProductSort } from "@/lib/products/public-queries";
import { getProviderCategories } from "@/lib/providers/queries";

export const instant = false;
export const metadata: Metadata = {
  title: "행사 상품",
  description: "사업자 확인을 마친 전문가의 행사 상품을 한곳에서 비교해 보세요.",
  robots: { index: false },
};

function chipClass(isActive: boolean) {
  return cn(
    "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm transition-colors",
    isActive ? "border-foreground bg-foreground font-semibold text-background" : "border-border bg-white text-foreground/80 hover:border-foreground/40",
  );
}

type Search = { category?: string; event?: string; region?: string; q?: string; sort?: string; page?: string };
const SORTS: { key: ProductSort; label: string }[] = [
  { key: "recent", label: "최신순" },
  { key: "price_asc", label: "낮은 가격순" },
  { key: "price_desc", label: "높은 가격순" },
];

function href(base: Search, change: Partial<Search>) {
  const next = { ...base, ...change, page: change.page };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `/products?${s}` : "/products";
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const sp = (await searchParams) as Search;
  const [categories, eventTypes] = await Promise.all([getProviderCategories(), listEventTypes()]);
  const category = categories.some((c) => c.slug === sp.category) ? sp.category : undefined;
  const eventType = eventTypes.some((t) => t.slug === sp.event) ? sp.event : undefined;
  const region = (BUSINESS_REGIONS as readonly string[]).includes(sp.region ?? "") ? sp.region : undefined;
  const q = (typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "") || undefined;
  const sort = (SORTS.find((s) => s.key === sp.sort)?.key ?? "recent") as ProductSort;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const base: Search = { category, event: eventType, region, q, sort: sort === "recent" ? undefined : sort };
  const { items, hasMore } = await listPublicProducts({ category, eventType, region, query: q, sort, page });
  const filtered = Boolean(category || eventType || region || q);

  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="products-page">
        <section data-dark className="relative isolate overflow-hidden bg-[#3a2a22] px-4 pt-12 pb-16 text-white sm:px-6 sm:pt-20 sm:pb-24">
          <Scene seed="products-hero" className="-z-10 sc-dusk" figure={false} />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/60 via-black/25 to-black/10" />
          <div className="mx-auto w-full max-w-6xl">
            <h1 className="font-display text-[38px] leading-[1.2] font-light tracking-[-0.03em] break-keep sm:text-[64px]">행사 상품</h1>
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-white/90">
              사업자 확인을 마친 전문가의 상품이에요. 가격은 시작가이고, 실제 금액은 상담으로 정해져요.
            </p>
            <Link href="/packages" className="mt-5 inline-flex h-11 items-center rounded-full bg-white px-6 text-sm font-bold text-[#1d1814] shadow-[0_14px_30px_-10px_rgba(0,0,0,.5)]" data-testid="packages-link">사회·축가·사진을 한 번에 요청하기</Link>
          </div>
        </section>

        <div className="mx-auto -mt-8 w-full max-w-6xl px-4 sm:-mt-10 sm:px-6"><div className="flex flex-col gap-4 rounded-[22px] border border-white/70 bg-white/90 p-5 shadow-[0_30px_60px_-24px_rgba(40,25,10,.4)] backdrop-blur sm:p-7" data-testid="product-filters">
          <form action="/products" method="get" className="flex items-center gap-2" data-testid="product-search-form" role="search">
            {category && <input type="hidden" name="category" value={category} />}
            {eventType && <input type="hidden" name="event" value={eventType} />}
            {region && <input type="hidden" name="region" value={region} />}
            <input type="search" name="q" defaultValue={q ?? ""} maxLength={40} placeholder="상품명·사업자 이름 검색" aria-label="상품 검색" className="h-12 w-full max-w-md rounded-full border border-border bg-white px-5 text-[15px]" data-testid="product-search-input" />
            <button type="submit" className="h-12 rounded-full bg-gradient-to-b from-[#3d2c24] to-[#1d1814] px-6 text-sm font-semibold text-white">검색</button>
          </form>
          <nav aria-label="분야" className="flex flex-wrap gap-2">
            <Link href={href(base, { category: undefined })} className={chipClass(!category)} aria-current={!category ? "page" : undefined}>전체 분야</Link>
            {categories.map((c) => (
              <Link key={c.slug} href={href(base, { category: c.slug })} className={chipClass(category === c.slug)} aria-current={category === c.slug ? "page" : undefined}>{c.name}</Link>
            ))}
          </nav>
          <nav aria-label="행사 유형" className="flex flex-wrap gap-2">
            <Link href={href(base, { event: undefined })} className={chipClass(!eventType)} aria-current={!eventType ? "page" : undefined}>전체 행사</Link>
            {eventTypes.map((t) => (
              <Link key={t.slug} href={href(base, { event: t.slug })} className={chipClass(eventType === t.slug)} aria-current={eventType === t.slug ? "page" : undefined}>{t.name}</Link>
            ))}
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form action="/products" method="get" className="flex items-center gap-2" data-testid="product-region-form">
              {category && <input type="hidden" name="category" value={category} />}
              {q && <input type="hidden" name="q" value={q} />}
              {eventType && <input type="hidden" name="event" value={eventType} />}
              {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
              <label htmlFor="region" className="text-sm text-muted-foreground">지역</label>
              <select id="region" name="region" defaultValue={region ?? ""} className="h-11 rounded-full border border-border bg-white px-4 text-sm">
                <option value="">전체</option>
                {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <button type="submit" className="h-12 rounded-full bg-gradient-to-b from-[#3d2c24] to-[#1d1814] px-6 text-sm font-semibold text-white">적용</button>
            </form>
            <nav aria-label="정렬" className="flex gap-3 text-sm">
              {SORTS.map((s) => (
                <Link key={s.key} href={href(base, { sort: s.key === "recent" ? undefined : s.key })} aria-current={sort === s.key ? "page" : undefined}
                  className={sort === s.key ? "font-semibold underline underline-offset-4" : "text-muted-foreground hover:underline"}>{s.label}</Link>
              ))}
            </nav>
          </div>
        </div>
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 pt-12 pb-20 sm:px-6">
          {items.length > 0 ? (
            <>
              <ul className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3" data-testid="product-list">
                {items.map((p) => <li key={p.slug}><ProductCard product={p} /></li>)}
              </ul>
              {(hasMore || page > 1) && (
                <nav aria-label="쪽 이동" className="mt-10 flex justify-center gap-4 text-sm">
                  {page > 1 && <Link href={href(base, { page: page > 2 ? String(page - 1) : undefined })} className="underline underline-offset-4">이전</Link>}
                  {hasMore && <Link href={href(base, { page: String(page + 1) })} className="underline underline-offset-4" data-testid="product-next">더 보기</Link>}
                </nav>
              )}
            </>
          ) : (
            <div className="border border-dashed border-border px-6 py-16 text-center" data-testid="empty-state">
              <p className="text-xl font-bold">{filtered ? "조건에 맞는 상품이 없어요" : "아직 공개된 상품이 없어요"}</p>
              <p className="mt-3 text-sm text-muted-foreground">{filtered ? "조건을 바꾸거나 줄여서 다시 찾아보세요." : "곧 전문가들의 상품이 올라와요."}</p>
              {filtered && <Link href="/products" className="mt-5 inline-block text-sm font-semibold underline underline-offset-4">조건 지우기</Link>}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
