import Link from "next/link";
import { ArrowRight, Aperture, Camera, ClipboardList, Drama, Flower2, LayoutGrid, Mic, MicVocal, Music, PartyPopper, Search, Speaker, Sparkles, UsersRound } from "lucide-react";

import { HeroPhoto } from "@/components/media/hero-photo";
import { PhotoCard } from "@/components/products/photo-card";
import { ProductCard } from "@/components/products/product-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Blue } from "@/components/layout/blue";
import { ProviderCard } from "@/components/providers/provider-card";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { listPublicProducts, listPublicProviders } from "@/lib/products/public-queries";
import { listEventTypes } from "@/lib/products/queries";
import { publicImageUrl } from "@/lib/storage/images";
import { getProviderCategories } from "@/lib/providers/queries";

/*
 * 홈: 웨딩·행사 전문가 중개. 로그인 없이 둘러볼 수 있고, 예약 요청만 가입이 필요하다.
 * 숫자·후기·사진은 실제 데이터만. 없으면 구역을 숨기거나 없다고 보여 주고 채우지 않는다.
 */
export const instant = false;

/** 구역 머리: 얇은 세리프 제목 (+ 전체 보기). 제목 위에 장식 문구를 붙이지 않는다. */
function Head({ title, href, more }: { title: React.ReactNode; href?: string; more?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="leading-[1.35] break-keep">{title}</h2>
      {href && (
        <Link href={href} className="flex min-h-11 shrink-0 items-center gap-1.5 text-[15px] font-bold text-brand hover:underline hover:underline-offset-4">
          {more ?? "전체 보기"}
          <ArrowRight aria-hidden className="size-4" strokeWidth={1.8} />
        </Link>
      )}
    </div>
  );
}

const ICONS: Record<string, typeof Mic> = {
  emcee: Mic, singer: Music, photo_video: Camera, planner: ClipboardList, studio: Aperture, decoration: Flower2, performance: Drama, mc: MicVocal,
  event_planner: UsersRound, sound_light: Speaker, party: PartyPopper, etc: Sparkles,
};

export default async function Home() {
  const [categories, productsRaw, providersRaw, popularRaw, eventTypes] = await Promise.all([
    getProviderCategories().catch(() => []),
    listPublicProducts({ sort: "recent", page: 1 }).catch(() => ({ items: [], hasMore: false })),
    listPublicProviders({ page: 1 }).catch(() => ({ items: [], hasMore: false })),
    listPublicProducts({ sort: "popular", page: 1 }).catch(() => ({ items: [], hasMore: false })),
    listEventTypes().catch(() => []),
  ]);
  const products = productsRaw.items.slice(0, 8);
  const providers = providersRaw.items.slice(0, 8);
  const popular = popularRaw.items.filter((p) => p.booking_count > 0).slice(0, 6); // 실제 확정 예약이 있는 상품만
  const featured = popular.length > 0 ? popular : products.slice(0, 6);
  const featuredTitle = popular.length > 0 ? "예약이 많은 상품" : "새로 올라온 상품";
  const heroProduct = [...popular, ...products].find((p) => p.cover_path); // 심사를 통과한 실제 사진만. 없으면 네이비 면
  const tiles = categories.map((c) => ({ key: c.slug, name: c.name, href: `/providers?category=${c.slug}`, Icon: ICONS[c.slug] ?? LayoutGrid }));

  return (
    <Blue className="relative">
      <SiteHeader overlay />
      <main className="flex-1 pb-6">
        {/* 첫 화면: 전문가가 올린 실제 사진 위에 검색과 행사 유형 */}
        <section data-dark className="relative flex min-h-[460px] flex-col justify-end overflow-hidden pt-24 pb-7 text-white sm:min-h-[560px] sm:pb-12">
          <HeroPhoto src={publicImageUrl("product-photos", heroProduct?.cover_path)} alt="" priority />
          <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
            <p lang="en" className="font-display text-[38px] leading-[1.14] sm:text-[60px]">Life is<br />more interesting<br />together</p>
            <h1 className="mt-4 font-sans! text-[16px]! leading-relaxed! font-medium! break-keep sm:text-[19px]!" data-testid="home-tagline">
              <span className="block">내 행사에 맞는 전문가,</span>
              <span className="block">직접 골라 구성하세요</span>
            </h1>
            <form action="/products" method="get" role="search" className="mt-5 flex h-13 max-w-xl items-center gap-2 rounded-full bg-white pr-1.5 pl-5 text-[#242424]" data-testid="home-search">
              <Search aria-hidden className="size-5 shrink-0 text-[#1b2636]" strokeWidth={1.8} />
              <input type="search" name="q" maxLength={40} placeholder="어떤 전문가를 찾으세요?" aria-label="상품·전문가 검색" className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] placeholder:text-[#6b6257]" />
              <button type="submit" className="h-10 shrink-0 rounded-full bg-[#1b2636] px-5 text-sm font-semibold text-white">검색</button>
            </form>
            <nav aria-label="행사 유형" className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <Link href="/products" className="inline-flex h-11 shrink-0 items-center rounded-full border border-white/40 bg-[#1b2636] px-5 text-sm font-semibold text-white" data-testid="home-products-link">전체<span className="sr-only"> 행사 상품 보기</span></Link>
              {eventTypes.map((t) => <Link key={t.slug} href={`/products?event=${t.slug}`} className="inline-flex h-11 shrink-0 items-center rounded-full bg-white px-4 text-sm text-[#242424]">{t.name}</Link>)}
            </nav>
            {heroProduct && <Link href={`/providers/${heroProduct.provider_slug}`} className="mt-3 inline-flex min-h-6 items-center text-[13px] text-white underline-offset-4 hover:underline">사진 {heroProduct.provider_name}</Link>}
          </div>
        </section>

        {/* 큰 사진 카드: 실제 예약이 많은 상품, 없으면 새로 올라온 상품 */}
        {featured.length > 0 && (
          <section className="mx-auto mt-8 w-full max-w-6xl px-4 sm:mt-12 sm:px-6" data-testid={popular.length > 0 ? "home-popular" : "home-new"} aria-label={featuredTitle}>
            <Head title={featuredTitle} href={popular.length > 0 ? "/products?sort=popular" : "/products"} more="더 보기" />
            <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:scroll-px-0 sm:gap-5 sm:px-0">
              {featured.map((p) => <li key={p.slug} className="w-[82vw] max-w-[380px] shrink-0 snap-start"><PhotoCard product={p} /></li>)}
            </ul>
          </section>
        )}

        <section className="mx-auto mt-8 w-full max-w-6xl px-4 sm:px-6" aria-label="행사 맞춤 구성">
          <Link href="/plan" className="flex items-center justify-between gap-4 rounded-2xl bg-[#e9d7c5] p-5 text-[#242424] sm:p-7" data-testid="home-plan-link">
            <span>
              <span className="block text-[18px] leading-snug font-semibold break-keep sm:text-[22px]">예산을 알려주시면 구성해 드려요</span>
              <span className="mt-1 block text-[14px] leading-relaxed text-[#4d4a44] break-keep">날짜와 필요한 서비스를 고르면 등록된 상품으로 여러 구성을 보여 드려요.</span>
            </span>
            <span className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full bg-white px-4 text-sm font-semibold">시작 <ArrowRight aria-hidden className="size-4" /></span>
          </Link>
        </section>

        {/* 분야: 눌러서 그 분야 전문가 프로필 보기 */}
        <section className="mx-auto mt-8 w-full max-w-6xl px-4 sm:mt-12 sm:px-6" aria-label="분야별로 찾기" data-testid="home-categories">
          <Head title="분야별 전문가" href="/providers" />
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6">
            {tiles.map(({ key, name, href, Icon }) => (
              <li key={key}>
                <Link href={href} className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border bg-white p-3 hover:border-[#1b2636]">
                  <Icon aria-hidden className="size-5 text-[#1b2636]" strokeWidth={1.6} />
                  <span className="mt-3 text-[14px] leading-tight font-medium break-keep">{name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 추천 전문가: 옆으로 넘겨 보기 */}
        <section className="mx-auto mt-10 w-full max-w-6xl px-4 sm:mt-14 sm:px-6" aria-label="추천 전문가" data-testid="home-providers">
          <Head title="추천 전문가" href="/providers" more="전체 보기" />
          {providers.length > 0 ? (
            <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 sm:scroll-px-0 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:gap-5 sm:px-0">
              {providers.map((p) => <li key={p.slug} className="w-[44vw] max-w-[220px] shrink-0 snap-start sm:w-[220px]"><ProviderCard provider={p} /></li>)}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">곧 사업자 확인을 마친 전문가들이 올라와요.</p>
          )}
        </section>

        {/* 지금 예약할 수 있는 상품: 목록형 */}
        {popular.length > 0 && products.length > 0 && (
          <section className="mx-auto mt-10 w-full max-w-6xl px-4 sm:mt-14 sm:px-6" data-testid="home-featured" aria-label="행사 상품">
            <Head title="새로 올라온 상품" href="/products" more="전체 보기" />
            <ul className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
              {products.map((p) => <li key={p.slug}><ProductCard product={p} /></li>)}
            </ul>
          </section>
        )}

        <section className="mx-auto mt-10 w-full max-w-6xl px-4 sm:mt-14 sm:px-6" aria-label="지역별 전문가" data-testid="home-regions">
          <Head title="지역별로 찾기" />
          <ul className="flex flex-wrap gap-2">
            {BUSINESS_REGIONS.map((r) => <li key={r}><Link href={`/providers?region=${encodeURIComponent(r)}`} className="inline-flex h-11 items-center rounded-full border border-border bg-white px-4 text-sm hover:border-[#1b2636]">{r}</Link></li>)}
          </ul>
        </section>

        {/* 믿을 수 있는 이유: 한 줄씩 */}
        <section className="mx-auto mt-10 w-full max-w-6xl px-4 sm:mt-14 sm:px-6" data-testid="home-promises" aria-label="라운디가 약속하는 것">
          <ul className="grid gap-3 sm:grid-cols-3">
            {[["사업자 확인", "사업자등록 정보를 운영팀이 확인한 전문가만 올라와요."], ["날짜 기준 예약", "전문가가 열어 둔 날짜만 보여서 예약이 겹치지 않아요."], ["예약한 사람만 후기", "행사가 끝난 뒤 실제로 예약한 분만 후기를 남겨요."]].map(([t, d]) => (
              <li key={t} className="rounded-xl border bg-white p-4">
                <p className="text-[15px] font-semibold">{t}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{d}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto mt-6 w-full max-w-6xl px-4 sm:px-6" aria-label="전문가 입점" data-testid="home-provider-apply">
          <Link href="/provider/apply" className="flex items-center justify-between gap-3 rounded-xl bg-[#1b2636] p-5 text-white">
            <span>
              <span className="block text-[17px] font-semibold">웨딩·행사 전문가이신가요?</span>
              <span className="mt-0.5 block text-sm text-[#e9d7c5]">입점은 무료예요. 사업자 확인 후 바로 고객을 만나 보세요.</span>
            </span>
            <ArrowRight aria-hidden className="size-5 shrink-0" />
          </Link>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
