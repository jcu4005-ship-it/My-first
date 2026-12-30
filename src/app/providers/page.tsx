import type { Metadata } from "next";
import Link from "next/link";

import { TextTabs } from "@/components/layout/text-tabs";
import { ProviderMosaic } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { listPublicProviders } from "@/lib/products/public-queries";
import { getProviderCategories } from "@/lib/providers/queries";

export const instant = false;
export const metadata: Metadata = {
  title: "전문가 찾기",
  description: "사회자·사진작가·축가 가수·플래너 등 사업자 확인을 마친 전문가 프로필을 한눈에 보세요.",
  robots: { index: false },
};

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
        <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 sm:pt-12">
          <TextTabs label="분야" testId="providers-categories" items={[{ key: "all", href: href(base, { category: undefined, page: undefined }), name: "전체", active: !category }, ...categories.map((c) => ({ key: c.slug, href: href(base, { category: c.slug, page: undefined }), name: c.name, active: category === c.slug, testId: `providers-category-${c.slug}` }))]} />
          <h1 className="mt-8 sm:mt-14" data-testid="providers-title">{current ? current.name : "전문가 찾기"}</h1>
          <p className="mt-3 max-w-md font-serif-kr text-[16px] leading-[1.75] break-keep">{current?.description || "사업자 확인을 마친 사람들이에요. 작업을 보고, 마음이 가는 사람의 상품을 예약하세요."}</p>
          <form action="/providers" method="get" className="mt-6 flex items-end gap-4" data-testid="providers-region-form">
            {category && <input type="hidden" name="category" value={category} />}
            <label htmlFor="provider-region" className="sr-only">지역</label>
            <select id="provider-region" name="region" defaultValue={region ?? ""} className="h-11 w-36 text-[17px] font-semibold">
              <option value="">전국</option>
              {BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button type="submit" className="h-11 text-[16px] font-bold underline decoration-2 underline-offset-[6px]">지역 적용</button>
          </form>
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 pt-9 pb-5 sm:px-6 sm:pt-16">
          {items.length === 0 ? (
            <div className="border py-8" data-testid="providers-empty">
              <p className="font-semibold">조건에 맞는 전문가가 아직 없어요</p>
              <p className="mt-2 text-sm text-muted-foreground">분야나 지역을 바꿔 보시거나, 행사 조건으로 등록된 상품을 찾아보세요.</p>
              <Link href="/plan" className="mt-4 inline-block text-sm font-semibold underline underline-offset-4">행사 맞춤 구성 해보기</Link>
            </div>
          ) : (
            <ProviderMosaic providers={items} testId="providers-list" />
          )}
          {hasMore && (
            <p className="mt-12"><Link href={href(base, { page: String(page + 1) })} className="text-[17px] font-bold underline decoration-2 underline-offset-[6px]">더 보기</Link></p>
          )}
          <p className="mt-12 text-sm text-muted-foreground">
            상품 가격으로 비교하려면 <Link href={category ? `/products?category=${category}` : "/products"} className="font-semibold underline underline-offset-4">행사 상품 보기</Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
