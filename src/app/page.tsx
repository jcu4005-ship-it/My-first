import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";

import { Blue } from "@/components/layout/blue";
import { CategoryRail } from "@/components/layout/category-rail";
import { SectionHead } from "@/components/layout/section-head";
import { ProductList } from "@/components/products/product-card";
import { ProviderList } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { categoryIcon, mood } from "@/config/mood";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, groupCategories } from "@/lib/categories/tree";
import { listPublicProducts, listPublicProviders } from "@/lib/products/public-queries";

/*
 * 홈: 대표 시안의 장면을 차례로 잇는다. 어두운 연회장 → 둥근 사진 분야 → 메이트 → 인물(행사 구성) → 상품 → 아치(행사 선택) → 기울어진 사진 → 입점.
 * 숫자·후기·메이트 사진은 실제 데이터만. 없으면 구역을 숨긴다. /images/mood 는 분위기 연출용이다.
 */
export const instant = false;

const pill = "inline-flex h-[52px] items-center justify-center gap-3 rounded-full px-7 text-[15px] font-medium";

export default async function Home() {
  const none = { items: [], hasMore: false };
  const [tree, recent, providersRaw, popularRaw] = await Promise.all([
    getCategoryTree().catch(() => EMPTY_TREE),
    listPublicProducts({ sort: "recent", page: 1 }).catch(() => none),
    listPublicProviders({ page: 1 }).catch(() => none),
    listPublicProducts({ sort: "popular", page: 1 }).catch(() => none),
  ]);
  const categories = groupCategories(tree.services, ["open"]);
  const events = groupCategories(tree.events, ["open", "coming_soon"]);
  const providers = providersRaw.items.slice(0, 8);
  const popular = popularRaw.items.filter((p) => p.booking_count > 0).slice(0, 6); // 실제 확정 예약이 있는 상품만
  const products = popular.length > 0 ? popular : recent.items.slice(0, 6);

  return (
    <Blue className="relative [&_footer]:mt-0">
      <SiteHeader overlay />
      <main className="flex-1 overflow-x-clip">
        <section data-dark className="relative h-[calc(100svh-90px)] min-h-[560px] max-h-[820px] overflow-hidden bg-[#1c1512] text-white lg:h-[620px]">
          <div className="absolute inset-0 lg:left-[42%]">
            <Image src={mood("banquet")} alt="" fill priority sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover object-[50%_30%]" />
            <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1c1512] via-[#1c1512]/45 to-[#1c1512]/20 lg:bg-linear-to-r lg:via-transparent lg:to-transparent" />
          </div>
          <div className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-6xl px-5 pb-16 lg:bottom-auto lg:top-[112px] lg:px-6 lg:pb-0">
            <h1 className="text-[34px]! leading-[1.35]! font-semibold! lg:text-[52px]!" data-testid="home-tagline">내 행사에 맞는 메이트,<br />직접 골라 구성하세요</h1>
            <form action="/products" method="get" role="search" className="pill-search mt-6 flex h-[54px] max-w-md items-center rounded-full border border-white/70 bg-[#1c1512]/45 pr-1.5 pl-5" data-testid="home-search">
              <input type="search" name="q" maxLength={40} placeholder="어떤 서비스를 찾으시나요?" aria-label="상품·메이트 검색" className="h-full min-w-0 flex-1 text-[15px] text-white! placeholder:text-white/85" />
              <button type="submit" aria-label="검색" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-[#1c1512]"><Search aria-hidden className="size-5" /></button>
            </form>
          </div>
        </section>

        <div className="relative -mt-7 rounded-t-[28px] bg-background pt-8 lg:mt-0 lg:rounded-none lg:pt-16">
          <section className="mx-auto max-w-6xl" aria-label="분야별로 찾기" data-testid="home-categories">
            <CategoryRail items={categories.map((c) => ({ slug: c.slug, name: c.name, image: c.image_path, href: `/providers?category=${c.slug}` }))} />
          </section>

          <section className="mx-auto max-w-6xl pt-12 lg:pt-24" aria-label="메이트" data-testid="home-providers">
            <div className="mb-3 px-5 lg:mb-6 lg:px-6"><SectionHead title="지금 만날 수 있는 메이트" href="/providers" srMore="메이트 더보기" /></div>
            {providers.length > 0 ? <ProviderList providers={providers} rail /> : <p className="px-5 text-muted-foreground lg:px-6">사업자 확인을 마친 메이트들이 곧 올라와요.</p>}
          </section>
        </div>

        <section data-dark className="relative mt-16 h-[720px] overflow-hidden bg-[#150f0b] text-white lg:mt-28 lg:h-[680px]" aria-label="행사 맞춤 구성">
          <div className="absolute inset-0 lg:right-1/2">
            <Image src={mood("bride")} alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover object-[50%_12%]" />
            <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#150f0b] via-[#150f0b]/55 via-40% to-transparent to-65% lg:bg-linear-to-l lg:via-transparent" />
          </div>
          <Link href="/plan" className="group absolute inset-x-0 bottom-0 mx-auto block w-full max-w-6xl px-5 pb-14 lg:top-1/2 lg:bottom-auto lg:-translate-y-1/2 lg:pb-0 lg:pl-[54%]" data-testid="home-plan-link">
            <span className="block text-[24px] leading-[1.5] font-semibold tracking-[-0.035em] break-keep lg:text-[36px]">날짜와 지역, 예산만 적으면<br />그날 가능한 메이트로<br />한 팀을 만들어 드려요.</span>
            <span className={`${pill} mt-7 border border-white/80 group-hover:bg-white group-hover:text-[#1c1512]`}>행사 맞춤 구성 <ArrowRight aria-hidden className="size-5" strokeWidth={1.6} /></span>
          </Link>
        </section>

        {products.length > 0 && (
          <section className="mx-auto max-w-6xl pt-14 lg:pt-28" data-testid={popular.length > 0 ? "home-popular" : "home-featured"} aria-label="행사 상품">
            <div className="mb-3 px-5 lg:mb-6 lg:px-6"><SectionHead title={popular.length > 0 ? "예약이 많은 서비스" : "새로 올라온 서비스"} href={popular.length > 0 ? "/products?sort=popular" : "/products"} srMore="행사 상품 더보기" /></div>
            <ProductList products={products} rail />
          </section>
        )}
        <Link href="/products" className="sr-only" data-testid="home-products-link">행사 상품 보기</Link>

        {events.length > 0 && (
          <section className="relative mt-16 overflow-hidden bg-[#f3ddd6] lg:mt-28" aria-label="행사 종류로 찾기" data-testid="home-events">
            <div className="absolute top-0 right-0 h-[350px] w-full [mask-image:linear-gradient(#000_70%,transparent)] lg:h-full lg:w-3/5 lg:[mask-image:none]"><Image src={mood("arch")} alt="" fill sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover object-right-top" /><span aria-hidden className="absolute inset-0 bg-linear-to-r from-[#f3ddd6]/80 to-[#f3ddd6]/0 to-50% lg:from-[#f3ddd6]" /></div>
            <div className="relative mx-auto max-w-6xl px-5 py-14 lg:px-6 lg:py-24">
              <h2 className="text-[28px]! leading-[1.35]! lg:text-[40px]!">오늘,<br />어떤 행사를<br />준비하시나요?</h2>
              <ul className="mt-9 grid max-w-xl grid-cols-2 gap-1.5">
                {events.map((t) => { const Icon = categoryIcon(t.icon); const box = "flex h-[124px] flex-col items-center justify-center rounded-2xl text-[15px] font-medium"; return (
                  <li key={t.slug} data-testid="home-event" data-slug={t.slug} data-status={t.status}>
                    {t.status === "open"
                      ? <Link href={`/products?event=${t.slug}`} className={`${box} gap-3 bg-[#fcf4f1] hover:bg-white`}><Icon aria-hidden className="size-7" strokeWidth={1.4} />{t.name}</Link>
                      : <div className={`${box} gap-2 bg-[#fcf4f1]/60 text-[#5a4d47]`}><Icon aria-hidden className="size-7" strokeWidth={1.4} /><span className="text-center break-keep">{t.name}</span><span className="text-[13px] font-normal">준비 중</span></div>}
                  </li>
                ); })}
              </ul>
            </div>
          </section>
        )}

        {/* 기울어진 사진 모음 */}
        <section className="relative overflow-hidden bg-[#ece4e0]" aria-label="메이트 모두 보기">
          <span aria-hidden className="absolute -top-10 right-0 h-[260px] w-1/2 origin-top-right -skew-x-[18deg] bg-[#1c1512]" />
          <Link href="/providers" className="group relative mx-auto block h-[640px] max-w-md lg:h-[600px] lg:max-w-6xl">
            {([["bouquet", "top-[56px] left-[-14px] h-[210px] w-[230px] -rotate-[14deg] lg:left-[4%] lg:h-[290px] lg:w-[310px]"], ["vase", "top-[128px] right-[-22px] h-[220px] w-[160px] rotate-[13deg] lg:right-[34%] lg:h-[330px] lg:w-[250px]"], ["veil", "top-[272px] left-[2px] h-[240px] w-[172px] -rotate-[11deg] lg:top-[190px] lg:left-[33%] lg:h-[330px] lg:w-[240px]"], ["aisle", "top-[352px] right-[-10px] h-[200px] w-[182px] rotate-[7deg] lg:top-[90px] lg:right-[4%] lg:h-[330px] lg:w-[330px]"]] as const).map(([n, c]) => (
              <span key={n} aria-hidden className={`absolute border-[5px] border-[#f8f3f0] ${c}`}><Image src={mood(n)} alt="" fill sizes="(min-width: 1024px) 330px, 230px" className="object-cover" /></span>
            ))}
            <span className="absolute inset-x-5 bottom-7 flex items-end justify-between text-[17px] leading-[1.6] font-medium lg:inset-x-6">
              <span>다양한 메이트와 함께하는<br />특별한 순간</span>
              <span className="flex size-[60px] items-center justify-center rounded-full bg-[#1c1512] text-white transition-transform group-hover:translate-x-1"><ArrowRight aria-hidden className="size-6" strokeWidth={1.5} /></span>
            </span>
          </Link>
        </section>

        <section className="mx-auto max-w-6xl px-5 pt-14 lg:px-6 lg:pt-24" aria-label="지역별 메이트" data-testid="home-regions">
          <h2>지역으로 찾기</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {BUSINESS_REGIONS.map((r) => <li key={r}><Link href={`/providers?region=${encodeURIComponent(r)}`} className="inline-flex h-11 items-center rounded-full bg-[#f3e6e0] px-5 text-[15px] hover:bg-[#ecd3c9]">{r}</Link></li>)}
          </ul>
        </section>
        <section className="mx-auto max-w-6xl px-5 py-14 lg:px-6 lg:py-24" data-testid="home-promises" aria-label="라운디가 약속하는 것">
          <p className="max-w-2xl text-[18px] leading-[1.75] font-medium tracking-[-0.025em] break-keep lg:text-[24px]">사업자 확인을 마친 메이트만 올라옵니다. 메이트가 열어 둔 날짜만 보여서 예약이 겹치지 않고, 후기는 실제로 예약한 분만 남깁니다.</p>
        </section>

        <section data-dark className="relative h-[600px] overflow-hidden bg-[#1c1512] text-white" aria-label="메이트 입점" data-testid="home-provider-apply">
          <div className="absolute inset-0 lg:left-[35%]"><Image src={mood("florals")} alt="" fill sizes="(min-width: 1024px) 65vw, 100vw" className="object-cover object-[60%_75%]" /><span aria-hidden className="absolute inset-0 bg-linear-to-b from-[#1c1512]/60 via-transparent to-[#1c1512] lg:bg-linear-to-r lg:from-[#1c1512] lg:to-transparent" /></div>
          <Link href="/provider/apply" className="absolute inset-0 mx-auto flex max-w-6xl flex-col px-5 pt-14 pb-12 lg:justify-center lg:px-6">
            <span className="text-[28px] leading-[1.4] font-medium tracking-[-0.035em] lg:text-[44px]">함께 만드는<br />더 특별한 순간</span>
            <span className="mt-3 text-[15px] lg:text-[17px]">메이트로서의 새로운 기회를 만나 보세요</span>
            <span className={`${pill} mt-auto bg-[#fcf4f1] text-[#1c1512] lg:mt-9 lg:self-start`}>메이트 입점 신청 <ArrowRight aria-hidden className="size-5" strokeWidth={1.6} /></span>
          </Link>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
