import type { Metadata } from "next";
import Link from "next/link";

import { Scene } from "@/components/media/scene";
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
    "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm transition-colors",
    isActive ? "border-foreground bg-foreground font-semibold text-background" : "border-border bg-white text-foreground/80 hover:border-foreground/40",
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
        <section data-dark className="relative isolate overflow-hidden bg-[#3a2a22] px-4 pt-12 pb-14 text-white sm:px-6 sm:pt-20 sm:pb-20">
          <Scene seed={category ?? "providers"} className="-z-10 sc-hall" figure={false} />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/30 to-black/20" />
          <div className="mx-auto w-full max-w-6xl">
            <h1 className="font-display text-[34px] leading-[1.25] font-light break-keep sm:text-[52px]" data-testid="providers-title">{current ? current.name : "전문가 찾기"}</h1>
            <p className="mt-3 max-w-xl text-[16px] leading-relaxed text-white/90">{current?.description || "사업자 확인을 마친 전문가의 프로필을 한눈에 보고, 마음에 드는 분께 예약을 요청하세요."}</p>
          </div>
        </section>

        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
          <nav aria-label="분야" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" data-testid="providers-categories">
            <Link href={href(base, { category: undefined, page: undefined })} className={chipClass(!category)}>전체</Link>
            {categories.map((c) => (
              <Link key={c.slug} href={href(base, { category: c.slug, page: undefined })} className={chipClass(category === c.slug)} data-testid={`providers-category-${c.slug}`}>{c.name}</Link>
            ))}
          </nav>
          <nav aria-label="지역" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
            <Link href={href(base, { region: undefined, page: undefined })} className={chipClass(!region)}>전국</Link>
            {BUSINESS_REGIONS.map((r) => (
              <Link key={r} href={href(base, { region: r, page: undefined })} className={chipClass(region === r)}>{r}</Link>
            ))}
          </nav>

          {items.length === 0 ? (
            <div className="mt-10 rounded-[18px] border p-8 text-center" data-testid="providers-empty">
              <p className="font-semibold">조건에 맞는 전문가가 아직 없어요</p>
              <p className="mt-2 text-sm text-muted-foreground">분야나 지역을 바꿔 보시거나, 한 번에 요청하면 운영팀이 맞는 전문가를 찾아 드려요.</p>
              <Link href="/packages" className="mt-4 inline-block text-sm font-semibold underline underline-offset-4">한 번에 요청하기</Link>
            </div>
          ) : (
            <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4" data-testid="providers-list">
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
