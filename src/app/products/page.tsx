import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Search as SearchIcon } from "lucide-react";

import { TextTabs } from "@/components/layout/text-tabs";
import { ProductList } from "@/components/products/product-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { groupCategories, resolveService } from "@/lib/categories/tree";
import { isValidIsoDay, kstToday } from "@/lib/products/schedule";
import { listPublicProducts, type ProductSort } from "@/lib/products/public-queries";

export const instant = false;
export const metadata: Metadata = {
  title: "행사 상품",
  description: "사업자 확인을 마친 메이트의 행사 상품을 한곳에서 비교해 보세요.",
  robots: { index: false },
};

type Search = { category?: string; event?: string; region?: string; q?: string; sort?: string; page?: string; min?: string; max?: string; day?: string; rating?: string };
const SORTS: { key: ProductSort; label: string }[] = [
  { key: "recent", label: "최신순" },
  { key: "popular", label: "예약 많은순" },
  { key: "rating", label: "평점순" },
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
  const { services, events } = await getCategoryTree();
  const categories = groupCategories(services, ["open"]);
  const eventTypes = groupCategories(events, ["open"]).flatMap((g) => [g, ...g.children]);
  const { current, group } = resolveService(services, sp.category);
  const category = current?.slug;
  const details = categories.find((c) => c.slug === group?.slug)?.children ?? [];
  const eventType = eventTypes.some((t) => t.slug === sp.event) ? sp.event : undefined;
  const region = (BUSINESS_REGIONS as readonly string[]).includes(sp.region ?? "") ? sp.region : undefined;
  const q = (typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "") || undefined;
  const sort = (SORTS.find((s) => s.key === sp.sort)?.key ?? "recent") as ProductSort;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const won = (v: unknown) => { const n = Number(typeof v === "string" && v.trim() !== "" ? v.replace(/,/g, "") : NaN); return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : undefined; };
  const min = won(sp.min);
  const max = won(sp.max);
  const today = kstToday();
  const day = typeof sp.day === "string" && isValidIsoDay(sp.day) && sp.day >= today ? sp.day : undefined;
  const rating = ["3", "4", "4.5"].includes(sp.rating ?? "") ? sp.rating : undefined;
  const base: Search = { category, event: eventType, region, q, sort: sort === "recent" ? undefined : sort, min: min?.toString(), max: max?.toString(), day, rating };
  const { items, hasMore } = await listPublicProducts({
    category, eventType, region, query: q, sort, page, day,
    minPrice: min === undefined ? undefined : min * 10_000, maxPrice: max === undefined ? undefined : max * 10_000, minRating: rating ? Number(rating) : undefined,
  });
  const detailCount = [region, min ?? max, day, rating].filter((v) => v !== undefined).length;
  const filtered = Boolean(category || eventType || region || q || min !== undefined || max !== undefined || day || rating);

  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="products-page">
        <div className="mx-auto w-full max-w-6xl px-5 pt-8 lg:px-6 lg:pt-16">
          <h1 className="text-[34px]! leading-[1.3]! lg:text-[52px]!">행사 상품</h1>
          <p className="mt-2 max-w-md text-[15px] leading-[1.7] break-keep text-muted-foreground">가격과 예약할 수 있는 날짜를 보고 바로 예약하세요.</p>
        </div>

        <div className="mx-auto w-full max-w-6xl px-5 lg:px-6"><div className="flex flex-col gap-2" data-testid="product-filters">
            <form action="/products" method="get" role="search" className="pill-search mt-6 flex h-[54px] max-w-md items-center rounded-full border border-[#cbbab2] bg-white pr-2 pl-5" data-testid="product-search-form">
              {category && <input type="hidden" name="category" value={category} />}
              {eventType && <input type="hidden" name="event" value={eventType} />}
              {(["region", "min", "max", "day", "rating", "sort"] as const).map((k) => base[k] && <input key={k} type="hidden" name={k} value={base[k]} />)}
              <input type="search" name="q" maxLength={40} defaultValue={q ?? ""} placeholder="상품명·메이트 이름 검색" aria-label="상품 검색" className="h-full min-w-0 flex-1 text-[15px] placeholder:text-[#6f625c]" data-testid="product-search-input" />
              <button type="submit" aria-label="검색" className="flex size-11 shrink-0 items-center justify-center"><SearchIcon aria-hidden className="size-5" /></button>
            </form>
          <Link href="/plan" className="mt-3 mb-4 flex items-center justify-between gap-4 overflow-hidden rounded-2xl bg-[#1c1512] py-5 pr-5 pl-6 text-[15px] leading-[1.6] font-medium text-white" data-testid="plan-link"><span>예산에 맞춰<br />여러 상품 구성하기</span><span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/70"><ArrowRight aria-hidden className="size-5" strokeWidth={1.5} /></span></Link>
          <TextTabs label="행사 유형" testId="product-events" items={[{ key: "all", href: href(base, { event: undefined }), name: "전체 행사", active: !eventType }, ...eventTypes.map((t) => ({ key: t.slug, href: href(base, { event: t.slug }), name: t.name, active: eventType === t.slug }))]} />
          <TextTabs label="분야" items={[{ key: "all", href: href(base, { category: undefined }), name: "전체 분야", active: !category }, ...categories.map((c) => ({ key: c.slug, href: href(base, { category: c.slug }), name: c.name, active: group?.slug === c.slug }))]} />
          {group && details.length > 0 && <TextTabs label={`${group.name} 세부 직군`} size="sm" testId="product-details" items={[{ key: "all", href: href(base, { category: group.slug }), name: "전체", active: category === group.slug }, ...details.map((c) => ({ key: c.slug, href: href(base, { category: c.slug }), name: c.name, active: category === c.slug }))]} />}
          <details className="mt-3" open={detailCount > 0 || undefined} data-testid="product-detail-filter">
            <summary className="min-h-11 cursor-pointer content-center text-[15px] font-bold">지역·날짜·가격·평점{detailCount > 0 ? ` (${detailCount}개 적용)` : ""}</summary>
            <form action="/products" method="get" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5 sm:items-end" data-testid="product-region-form">
              {(["category", "q", "event", "sort"] as const).map((k) => base[k] && <input key={k} type="hidden" name={k} value={base[k]} />)}
              <div>
                <label htmlFor="region" className="text-sm">지역</label>
                <select id="region" name="region" defaultValue={region ?? ""} className="mt-1 h-11 w-full border px-3 text-sm"><option value="">전체</option>{BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}</select>
              </div>
              <div>
                <label htmlFor="filter-day" className="text-sm">예약할 날짜</label>
                <input id="filter-day" type="date" name="day" min={today} defaultValue={day ?? ""} className="mt-1 h-11 w-full border px-3 text-sm" />
              </div>
              <fieldset className="col-span-2 sm:col-span-1">
                <legend className="text-sm">가격 (만원)</legend>
                <span className="mt-1 flex items-center gap-1.5">
                  <input name="min" inputMode="numeric" defaultValue={min ?? ""} maxLength={6} aria-label="최소 가격(만원)" placeholder="최소" className="h-11 w-full min-w-0 border px-3 text-sm" />~
                  <input name="max" inputMode="numeric" defaultValue={max ?? ""} maxLength={6} aria-label="최대 가격(만원)" placeholder="최대" className="h-11 w-full min-w-0 border px-3 text-sm" />
                </span>
              </fieldset>
              <div>
                <label htmlFor="filter-rating" className="text-sm">평점</label>
                <select id="filter-rating" name="rating" defaultValue={rating ?? ""} className="mt-1 h-11 w-full border px-3 text-sm"><option value="">전체</option><option value="3">3점 이상</option><option value="4">4점 이상</option><option value="4.5">4.5점 이상</option></select>
              </div>
              <button type="submit" className="h-11 self-end rounded-full bg-[#1c1512] px-6 text-sm font-semibold text-white">적용</button>
            </form>
          </details>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="정렬" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {SORTS.map((s) => (
                <Link key={s.key} href={href(base, { sort: s.key === "recent" ? undefined : s.key })} aria-current={sort === s.key ? "page" : undefined}
                  className={sort === s.key ? "font-semibold underline underline-offset-4" : "text-muted-foreground hover:underline"}>{s.label}</Link>
              ))}
            </nav>
          </div>
        </div>
        </div>

        <div className="mx-auto w-full max-w-6xl px-5 pt-7 pb-16 lg:px-6 lg:pt-10">
          {items.length > 0 ? (
            <>
              <ProductList products={items} testId="product-list" />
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
              <p className="mt-3 text-sm text-muted-foreground">{filtered ? "조건을 바꾸거나 줄여서 다시 찾아보세요." : "곧 메이트들의 상품이 올라와요."}</p>
              {filtered && <Link href="/products" className="mt-5 inline-block text-sm font-semibold underline underline-offset-4">조건 지우기</Link>}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
