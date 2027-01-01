import type { Metadata } from "next";
import Link from "next/link";
import { Search as SearchIcon } from "lucide-react";

import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { Blue } from "@/components/layout/blue";
import { EventSwitch } from "@/components/layout/event-switch";
import { ServicePicks } from "@/components/layout/service-grid";
import { ProductList } from "@/components/products/product-card";
import { ExampleMates } from "@/components/providers/example-mates";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PickRow } from "@/components/ui/pick-row";
import { Sheet } from "@/components/ui/sheet";
import { EXAMPLE_MATES } from "@/config/example-mates";
import { homeServicePhoto } from "@/config/mood";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { resolveEvent, servicesForEvent } from "@/lib/categories/tree";
import { isValidIsoDay, kstToday } from "@/lib/products/schedule";
import { readSearch } from "@/lib/products/search-words";
import { listPublicProducts, type ProductSort } from "@/lib/products/public-queries";

export const instant = false;
export const metadata: Metadata = {
  title: "상품 검색",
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

/** 하나만 고르는 조건: 누르면 아래에서 목록이 올라온다 */
const Pick = ({ base, label, title, testId, on, items }: { base: Search; on: boolean; label: string; title: string; testId: string; items: { name: string; change: Partial<Search>; on: boolean }[] }) => (
  <Sheet label={label} title={title} testId={testId} on={on}><ul>{items.map((r) => <li key={r.name}><PickRow href={href(base, r.change)} on={r.on}>{r.name}</PickRow></li>)}</ul></Sheet>
);

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const sp = (await searchParams) as Search;
  const tree = await getCategoryTree();
  const event = resolveEvent(tree, sp.event);
  const services = servicesForEvent(tree, event);
  const eventType = event?.slug;
  const typed = (typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "") || undefined;
  const picked = { category: services.find((s) => s.slug === sp.category)?.slug, region: (BUSINESS_REGIONS as readonly string[]).includes(sp.region ?? "") ? sp.region : undefined };
  const sort = (SORTS.find((s) => s.key === sp.sort)?.key ?? "recent") as ProductSort;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const won = (v: unknown) => { const n = Number(typeof v === "string" && v.trim() !== "" ? v.replace(/,/g, "") : NaN); return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : undefined; };
  const min = won(sp.min);
  const max = won(sp.max);
  const today = kstToday();
  const day = typeof sp.day === "string" && isValidIsoDay(sp.day) && sp.day >= today ? sp.day : undefined;
  const rating = ["3", "4", "4.5"].includes(sp.rating ?? "") ? sp.rating : undefined;
  const range = { minPrice: min === undefined ? undefined : min * 10_000, maxPrice: max === undefined ? undefined : max * 10_000, minRating: rating ? Number(rating) : undefined };
  const find = (c: string | undefined, r: string | undefined, query: string | undefined) => listPublicProducts({ category: c, eventType, region: r, query, sort, page, day, ...range });
  // 검색어: 모르는 말이 섞여 있으면 상품명·메이트 이름부터 찾고, 없거나 아는 말뿐이면 직군·지역으로 찾는다 (F1)
  const read = typed ? readSearch(typed, services) : undefined;
  const known = Boolean(read && (read.category || read.region));
  const literal = typed && (!known || read!.rest) ? await find(picked.category, picked.region, typed) : undefined;
  const byWords = known && (!literal || (literal.items.length === 0 && page === 1)) ? read! : undefined;
  const category = byWords?.category ?? picked.category;
  const region = byWords?.region ?? picked.region;
  const q = (byWords ? byWords.rest : typed) || undefined;
  const base: Search = { category, event: eventType, region, q, sort: sort === "recent" ? undefined : sort, min: min?.toString(), max: max?.toString(), day, rating };
  const names = new Map(services.map((s) => [s.slug, s.name]));
  const { items, hasMore } = literal && !byWords ? literal : await find(category, region, q);
  const readAs = byWords && [byWords.region, byWords.category && names.get(byWords.category)].filter(Boolean).join(" ");
  const priced = min !== undefined || max !== undefined;
  const narrowed = Boolean(region || q || priced || day || rating);
  // 조건 때문에 빈 것이 아니라 상품이 하나도 없을 때만 예시를 보여 준다
  const none = items.length === 0 && page === 1 && !q && (!narrowed || (await listPublicProducts({ category, eventType, sort: "recent", page: 1 })).items.length === 0);
  const filtered = Boolean(category || narrowed);
  const dayLabel = day ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일` : "날짜";
  const priceLabel = priced ? (min !== undefined && max !== undefined ? `${min}~${max}만원` : min !== undefined ? `${min}만원 이상` : `${max}만원 이하`) : "가격";
  const keep = (skip: string[]) => Object.entries(base).map(([k, v]) => v && !skip.includes(k) && <input key={k} type="hidden" name={k} value={v} />);

  return (
    <Blue>
      <SiteHeader pcOnly />
      <main className="flex-1" data-testid="products-page">
        <div className="search-band">
          <div className="mx-auto w-full max-w-6xl px-5 pb-6">
            <AppBar back={eventType ? `/providers?event=${eventType}` : "/providers"} title="상품 검색" />
            <p className="mt-1 text-[24px] leading-[1.35] font-semibold! tracking-[-0.03em] break-keep">{event ? `${event.name}에` : "행사에"} 꼭 맞는 상품을 찾아보세요</p>
            <form action="/products" method="get" role="search" className="pill-search mt-4 flex h-[56px] items-center pr-1 pl-5 lg:max-w-xl" data-testid="product-search-form">
              {keep(["q"])}
              <input type="search" name="q" maxLength={40} defaultValue={typed ?? ""} placeholder="직군, 상품, 메이트 이름" aria-label="상품 검색" className="h-full min-w-0 flex-1 text-[16px] placeholder:text-muted-foreground" data-testid="product-search-input" />
              <button type="submit" aria-label="검색" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-white active:bg-[var(--brand-deep)]"><SearchIcon aria-hidden className="size-5" strokeWidth={2.2} /></button>
            </form>
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-5 pt-6 pb-12">
          <nav aria-label="직군으로 찾기"><ServicePicks rail on={category} items={services.map((c) => ({ slug: c.slug, name: c.name, href: href(base, { category: category === c.slug ? undefined : c.slug }), photo: homeServicePhoto(c.slug, c.image_path) }))} /></nav>
          <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pt-5 pb-6 [scrollbar-width:none] sm:gap-2" data-testid="product-filters">
            <EventSwitch tree={tree} event={event} href={(s) => href(base, { event: s, category: undefined })} all={href(base, { event: undefined, category: undefined })} />
            <Sheet label={category ? names.get(category)! : "직군"} title="직군" testId="filter-category" on={Boolean(category)}>
              <ServicePicks on={category} testId={(s) => `pick-${s}`} items={services.map((c) => ({ slug: c.slug, name: c.name, href: href(base, { category: c.slug }), photo: homeServicePhoto(c.slug, c.image_path) }))} />
              {category && <Link href={href(base, { category: undefined })} className="btn mt-5 w-full">직군 상관없이 보기</Link>}
            </Sheet>
            <Sheet label={dayLabel} title="행사 날짜" testId="filter-day" on={Boolean(day)}>
              <form action="/products" method="get" className="flex flex-col gap-3 pb-1">
                {keep(["day"])}
                <label htmlFor="filter-day-input" className="text-[14px] text-muted-foreground">이 날짜에 예약할 수 있는 상품만 보여 드립니다.</label>
                <input id="filter-day-input" type="date" name="day" required min={today} defaultValue={day ?? ""} className="w-full" />
                <button type="submit" className="btn btn-1 w-full">날짜 적용하기</button>
                {day && <Link href={href(base, { day: undefined })} className="btn w-full">날짜 지우기</Link>}
              </form>
            </Sheet>
            <Pick base={base} label={region ?? "지역"} title="활동 지역" testId="filter-region" on={Boolean(region)} items={[undefined, ...BUSINESS_REGIONS].map((r) => ({ name: r ?? "전국", change: { region: r }, on: region === r }))} />
            <Sheet label={priceLabel} title="가격" testId="filter-price" on={priced}>
              <form action="/products" method="get" className="flex flex-col gap-3 pb-1">
                {keep(["min", "max"])}
                <div className="flex items-end gap-2">
                  {([["min", "최소 (만원)", min], ["max", "최대 (만원)", max]] as const).map(([k, l, v]) => (
                    <label key={k} className="min-w-0 flex-1 text-[14px]">{l}<input name={k} inputMode="numeric" maxLength={6} defaultValue={v ?? ""} className="mt-1 w-full" /></label>
                  ))}
                </div>
                <button type="submit" className="btn btn-1 w-full">가격 적용하기</button>
                {priced && <Link href={href(base, { min: undefined, max: undefined })} className="btn w-full">가격 조건 지우기</Link>}
              </form>
            </Sheet>
            <Pick base={base} label={rating ? `${rating}점 이상` : "평점"} title="평점" testId="filter-rating" on={Boolean(rating)} items={[undefined, "3", "4", "4.5"].map((r) => ({ name: r ? `${r}점 이상` : "상관없음", change: { rating: r }, on: rating === r }))} />
            <Pick base={base} label={SORTS.find((s) => s.key === sort)!.label} title="보여 주는 순서" testId="filter-sort" on={sort !== "recent"} items={SORTS.map((s) => ({ name: s.label, change: { sort: s.key === "recent" ? undefined : s.key }, on: sort === s.key }))} />
          </div>
          {readAs && !q && <p role="status" className="pb-5 text-[15px] leading-[1.6]" data-testid="search-read-as"><b>{readAs}</b> {items.length > 0 ? "조건으로 찾았습니다." : "조건에 맞는 실제 메이트는 아직 없습니다."}</p>}
          {items.length > 0 ? (
            <>
              <ProductList products={items} testId="product-list" />
              {(hasMore || page > 1) && (
                <nav aria-label="쪽 이동" className="mt-10 flex justify-center gap-4 text-sm">
                  {page > 1 && <Link href={href(base, { page: page > 2 ? String(page - 1) : undefined })} className="btn">이전 상품 보기</Link>}
                  {hasMore && <Link href={href(base, { page: String(page + 1) })} className="btn" data-testid="product-next">다음 상품 보기</Link>}
                </nav>
              )}
            </>
          ) : none && eventType === "wedding" && (!category || category in EXAMPLE_MATES) ? <ExampleMates grid category={category} names={names} /> : (
            <EmptyPhoto testId="empty-state" photo="garden" at="0% 50%" title={typed && q ? `"${typed}" 검색 결과가 없습니다` : filtered ? "조건에 맞는 상품이 없습니다" : "아직 공개된 상품이 없습니다"}>
              {filtered && <><p className="mt-2 text-[15px] text-muted-foreground">{q ? "직군 이름으로 찾아보세요. 예: 사회자, 서울 축가" : "조건을 바꿔 보세요."}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {q && byWords && <Link href={href(base, { q: undefined })} className="btn btn-1" data-testid="search-known">{readAs} 모두 보기</Link>}
                  <Link href={eventType ? `/products?event=${eventType}` : "/products"} className={q && byWords ? "btn" : "btn btn-1"}>조건 모두 지우기</Link>
                </div></>}
            </EmptyPhoto>
          )}
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
