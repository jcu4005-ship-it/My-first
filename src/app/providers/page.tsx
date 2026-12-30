import type { Metadata } from "next";
import Link from "next/link";

import { ProviderCard } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { listPublicProviders } from "@/lib/products/public-queries";
import { getProviderCategories } from "@/lib/providers/queries";
import { cn } from "@/lib/utils";

export const instant = false;
export const metadata: Metadata = {
  title: "전문가 찾기",
  description: "사회자·사진작가·축가 가수·플래너 등 사업자 확인을 마친 전문가 프로필을 한눈에 보세요.",
  robots: { index: false },
};

function chipClass(isActive: boolean) {
  return cn(
    "inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm transition-colors",
    isActive ? "border-[#1b2636] bg-[#1b2636] font-semibold text-white" : "border-border bg-white text-foreground/80 hover:border-foreground/40",
  );
}

type Search = { category?: string; region?: string; page?: string };
function href(base: Search, change: Partial<Search>) {
  const next = { ...base, ...change };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `/providers?${s}` : "/providers";
}

export default async function ProvidersPage({ searchParams }: PageProps<"/providers">) {
  const sp = (await searchParams) as Search;
  const categories = await getProviderCategories();
  const category = categories.some((c) => c.slug === sp.category) ? sp.category : undefined;
  const region = (BUSINESS_REGIONS as readonly string[]).includes(sp.region ?? "") ? sp.region : undefined;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const base: Search = { category, region };
  const { items, hasMore } = await listPublicProviders({ category, region, page });
  const current = categories.find((c) => c.slug === category);

  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="providers-page">
        <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 sm:pt-10">
          <h1 className="font-display" data-testid="providers-title">{current ? current.name : "전문가 찾기"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{current?.description || "사업자 확인을 마친 전문가의 프로필을 한눈에 보고, 마음에 드는 분의 상품을 예약하세요."}</p>
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
          <nav aria-label="분야" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" data-testid="providers-categories">
            <Link href={href(base, { category: undefined, page: undefined })} className={chipClass(!category)}>전체</Link>
            {categories.map((c) => (
              <Link key={c.slug} href={href(base, { category: c.slug, page: undefined })} className={chipClass(category === c.slug)} data-testid={`providers-category-${c.slug}`}>{c.name}</Link>
            ))}
          </nav>
          <form action="/providers" method="get" className="mt-3 flex items-center gap-2" data-testid="providers-region-form">
            {category && <input type="hidden" name="category" value={category} />}
            <label htmlFor="provider-region" className="text-sm">지역</label>
            <select id="provider-region" name="region" defaultValue={region ?? ""} className="h-11 border px-3 text-sm">
              <option value="">전국</option>
              {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button type="submit" className="h-11 rounded-full border border-[#1b2636] px-5 text-sm font-semibold text-[#1b2636]">적용</button>
          </form>

          {items.length === 0 ? (
            <div className="mt-10 rounded-xl border p-8 text-center" data-testid="providers-empty">
              <p className="font-semibold">조건에 맞는 전문가가 아직 없어요</p>
              <p className="mt-2 text-sm text-muted-foreground">분야나 지역을 바꿔 보시거나, 행사 조건으로 등록된 상품을 찾아보세요.</p>
              <Link href="/plan" className="mt-4 inline-block text-sm font-semibold underline underline-offset-4">행사 맞춤 구성 해보기</Link>
            </div>
          ) : (
            <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4" data-testid="providers-list">
              {items.map((p) => <li key={p.slug}><ProviderCard provider={p} /></li>)}
            </ul>
          )}
          {hasMore && (
            <p className="mt-10 text-center"><Link href={href(base, { page: String(page + 1) })} className={chipClass(false)}>더 보기</Link></p>
          )}
          <p className="mt-10 text-center text-sm text-muted-foreground">
            상품 가격으로 비교하려면 <Link href={category ? `/products?category=${category}` : "/products"} className="font-semibold underline underline-offset-4">행사 상품 보기</Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
