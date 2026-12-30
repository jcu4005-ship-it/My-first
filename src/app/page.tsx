import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";

import { LogoSymbol } from "@/components/brand/logo";
import { Blue } from "@/components/layout/blue";
import { Cover } from "@/components/media/cover";
import { ProductProgram } from "@/components/products/product-card";
import { ProviderMosaic } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { formatPrice } from "@/lib/format";
import { listPublicProducts, listPublicProviders } from "@/lib/products/public-queries";
import { getProviderCategories } from "@/lib/providers/queries";
import { publicImageUrl } from "@/lib/storage/images";

/*
 * 홈 = 잡지의 표지와 차례. 큰 문장 → 표지(전문가 작업 사진) → 글자 색인 → 행사 구성 → 전문가 지면 → 순서지.
 * 숫자·후기·사진은 실제 데이터만. 없으면 구역을 숨기거나 활자 표지로 보여 주고 채우지 않는다.
 */
export const instant = false;

const wrap = "mx-auto w-full max-w-6xl px-4 sm:px-6";
const more = "inline-flex min-h-11 items-center gap-2 text-[16px] font-bold underline decoration-2 underline-offset-[6px]";

export default async function Home() {
  const none = { items: [], hasMore: false };
  const [categories, recent, providersRaw, popularRaw] = await Promise.all([
    getProviderCategories().catch(() => []),
    listPublicProducts({ sort: "recent", page: 1 }).catch(() => none),
    listPublicProviders({ page: 1 }).catch(() => none),
    listPublicProducts({ sort: "popular", page: 1 }).catch(() => none),
  ]);
  const providers = providersRaw.items.slice(0, 6);
  const popular = popularRaw.items.filter((p) => p.booking_count > 0).slice(0, 6); // 실제 확정 예약이 있는 상품만
  const program = popular.length > 0 ? popular : recent.items.slice(0, 6);
  const lead = [...popular, ...recent.items].find((p) => p.cover_path) ?? recent.items[0]; // 심사를 통과한 실제 작업 사진. 없으면 활자 표지

  return (
    <Blue>
      <SiteHeader />
      <main className="flex-1 overflow-x-clip">
        {/* 표지 */}
        <section className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] pt-7 sm:pt-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center lg:gap-10 lg:pt-6">
          <div className="px-4 sm:px-6 lg:pr-0 lg:pb-12">
            <h1 className="text-[clamp(28px,9.7vw,60px)]! leading-[1.1]! tracking-[-0.06em]! whitespace-nowrap lg:text-[clamp(52px,5.4vw,68px)]!" data-testid="home-tagline">
              <span className="block">내 행사에 맞는 전문가,</span>
              <span className="block">직접 골라 구성하세요</span>
            </h1>
            <form action="/products" method="get" role="search" className="mt-7 flex h-14 max-w-xl items-center border-b-2 border-[#1b2636] lg:mt-12" data-testid="home-search">
              <input type="search" name="q" maxLength={40} placeholder="사회자, 축가, 스튜디오 이름" aria-label="상품·전문가 검색" className="h-full min-w-0 flex-1 border-0! text-[18px] placeholder:text-[#6b7280]" />
              <button type="submit" aria-label="검색" className="flex size-14 shrink-0 items-center justify-end"><Search aria-hidden className="size-6" strokeWidth={2.2} /></button>
            </form>
            <Link href="/products" className="sr-only" data-testid="home-products-link">행사 상품 보기</Link>
          </div>
          {lead && (
            <Link href={`/products/${lead.slug}`} className="group mt-8 flex items-end lg:mt-0" data-testid="home-lead">
              {/* 라운디의 표식: 사진 옆에 세로로 세운 전문가 이름 */}
              <span className="w-[60px] shrink-0 pr-2.5 pb-10 pl-4 text-[27px] leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap [writing-mode:vertical-rl] sm:w-[88px] sm:pr-4 sm:pl-6 sm:text-[38px] lg:w-[64px] lg:pl-0">{lead.provider_name.slice(0, 14)}</span>
              <span className="min-w-0 flex-1">
                <span className="relative block aspect-[4/5] max-h-[620px] lg:max-h-[540px] w-full overflow-hidden bg-[#dfe3e8]">
                  <Cover src={publicImageUrl("product-photos", lead.cover_path)} alt={`${lead.provider_name}의 작업 사진`} word={lead.category_name} seed={lead.slug} priority sizes="(min-width: 1024px) 480px, 86vw" />
                </span>
                <span className="mt-3 flex items-baseline justify-between gap-4 pr-4 text-[15px] sm:pr-6">
                  <span className="min-w-0 font-semibold break-keep group-hover:underline group-hover:underline-offset-4">{lead.title}</span>
                  {lead.starting_price != null && <span className="shrink-0 tabular-nums">{formatPrice(lead.starting_price)}</span>}
                </span>
              </span>
            </Link>
          )}
        </section>

        {/* 글자 색인: 분야를 큰 글자로 이어 쓴다 */}
        <section data-dark className="mt-16 bg-[#1b2636] py-14 text-white sm:mt-24 sm:py-24" aria-label="분야별로 찾기" data-testid="home-categories">
          <div className={wrap}>
            <h2 className="text-[17px]! font-medium!">누구와 함께할까요?</h2>
            <ul className="mt-5 flex flex-wrap gap-x-[0.55em] gap-y-1 text-[clamp(30px,9vw,64px)] leading-[1.28] font-extrabold tracking-[-0.055em]">
              {categories.map((c) => <li key={c.slug}><Link href={`/providers?category=${c.slug}`} className="whitespace-nowrap decoration-[3px] underline-offset-[8px] hover:text-[#e9d7c5] hover:underline">{c.name}</Link></li>)}
              <li><Link href="/providers" className="whitespace-nowrap text-[#e9d7c5] decoration-[3px] underline-offset-[8px] hover:underline">모두 보기</Link></li>
            </ul>
          </div>
        </section>

        {/* 행사 맞춤 구성: 조건을 문장으로 */}
        <section className="relative overflow-hidden bg-[#e9d7c5] py-14 sm:py-24" aria-label="행사 맞춤 구성">
          <LogoSymbol className="absolute -right-24 -bottom-24 w-72 text-[#1b2636] opacity-10 sm:w-[440px]" />
          <Link href="/plan" className={`${wrap} relative block`} data-testid="home-plan-link">
            <span className="block text-[clamp(30px,8.6vw,60px)] leading-[1.2] font-extrabold tracking-[-0.055em] break-keep">날짜와 지역,<br />예산만 적으면<br />한 팀이 됩니다</span>
            <span className="mt-5 block max-w-md font-serif-kr text-[16px] leading-[1.8] break-keep">사회자부터 꽃까지, 그날 예약할 수 있는 상품으로 구성을 만들어 드려요. 마음에 드는 사람으로 바꿔 담을 수 있어요.</span>
            <span className="mt-8 inline-flex h-14 items-center gap-3 bg-[#1b2636] px-6 text-[16px] font-bold text-white">행사 맞춤 구성 시작 <ArrowRight aria-hidden className="size-5" /></span>
          </Link>
        </section>

        {/* 전문가 지면 */}
        <section className={`${wrap} pt-16 sm:pt-28`} aria-label="전문가" data-testid="home-providers">
          <h2 className="mb-7 text-[clamp(30px,8.6vw,60px)]! leading-[1.15]! tracking-[-0.055em]! sm:mb-12">지금 만날 수 있는<br className="sm:hidden" /> 사람들</h2>
          {providers.length > 0 ? <ProviderMosaic providers={providers} /> : <p className="font-serif-kr text-[18px] leading-relaxed">사업자 확인을 마친 전문가들이 곧 올라와요.</p>}
          <p className="mt-10"><Link href="/providers" className={more}>전문가 모두 보기</Link></p>
        </section>

        {/* 순서지: 사진 없이 이름과 가격 */}
        {program.length > 0 && (
          <section className={`${wrap} pt-16 sm:pt-28`} data-testid={popular.length > 0 ? "home-popular" : "home-featured"} aria-label="행사 상품">
            <h2 className="mb-7 text-[26px]! sm:mb-10 sm:text-[34px]!">{popular.length > 0 ? "예약이 많은 상품" : "새로 올라온 상품"}</h2>
            <ProductProgram products={program} />
            <p className="mt-9"><Link href={popular.length > 0 ? "/products?sort=popular" : "/products"} className={more}>상품 모두 보기</Link></p>
          </section>
        )}

        <section className={`${wrap} pt-16 sm:pt-28`} aria-label="지역별 전문가" data-testid="home-regions">
          <h2 className="text-[26px]! sm:text-[34px]!">어디서 하세요?</h2>
          <ul className="mt-4 flex flex-wrap gap-x-5 text-[20px] font-medium tracking-[-0.02em] sm:gap-x-7 sm:text-[24px]">
            {BUSINESS_REGIONS.map((r) => <li key={r}><Link href={`/providers?region=${encodeURIComponent(r)}`} className="inline-flex min-h-11 items-center hover:underline hover:decoration-2 hover:underline-offset-[6px]">{r}</Link></li>)}
          </ul>
        </section>

        <section className={`${wrap} pt-16 sm:pt-28`} data-testid="home-promises" aria-label="라운디가 약속하는 것">
          <p className="max-w-3xl font-serif-kr text-[20px] leading-[1.75] break-keep sm:text-[28px]">사업자 확인을 마친 전문가만 올라옵니다. 전문가가 열어 둔 날짜만 보여서 예약이 겹치지 않고, 후기는 실제로 예약한 분만 남깁니다.</p>
        </section>

        <section className={`${wrap} pt-14 sm:pt-20`} aria-label="전문가 입점" data-testid="home-provider-apply">
          <Link href="/provider/apply" className="group flex items-end justify-between gap-4">
            <span className="text-[26px] leading-[1.25] font-extrabold tracking-[-0.045em] break-keep group-hover:underline group-hover:decoration-[3px] group-hover:underline-offset-8 sm:text-[40px]">행사 전문가라면,<br />라운디에서 이름을 거세요</span>
            <ArrowRight aria-hidden className="mb-1 size-8 shrink-0" strokeWidth={2.2} />
          </Link>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
