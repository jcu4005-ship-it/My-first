import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Star } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { Portfolio } from "@/components/providers/portfolio";
import { InSiteBack } from "@/components/layout/in-site-back";
import { StickyBar } from "@/components/layout/sticky-bar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { formatShort } from "@/lib/format";
import { getCategoryTree } from "@/lib/categories/queries";
import { getHallSlugs, getPublicProvider } from "@/lib/products/public-queries";
import { VERIFICATION_LABEL } from "@/lib/providers/queries";
import { kstToday } from "@/lib/products/schedule";
import { readTrip, withTrip } from "@/lib/trip";
import { publicImageUrl } from "@/lib/storage/images";

export const instant = false;

export async function generateMetadata({ params }: PageProps<"/providers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicProvider(slug);
  return { title: p ? p.name : "메이트" };
}

export default async function ProviderPublicPage({ params, searchParams }: PageProps<"/providers/[slug]">) {
  const { slug } = await params;
  const p = await getPublicProvider(slug);
  if (!p) notFound();
  const trip = readTrip(await searchParams, kstToday());
  const tabs = [
    { href: "#about", label: "소개" },
    ...(p.portfolio.length + p.photos.length + p.videos.length > 0 ? [{ href: "#portfolio", label: "포트폴리오" }] : []),
    { href: "#products", label: "상품" },
    ...(p.career ? [{ href: "#career", label: "경력" }] : []),
  ];
  const [halls, tree] = await Promise.all([getHallSlugs(p.products.map((x) => x.slug)), getCategoryTree()]);
  const from = p.products.filter((x) => !halls.has(x.slug)).map((x) => x.starting_price).filter((v): v is number => v != null).sort((a, b) => a - b)[0];
  return (
    <div className="theme-blue look flex min-h-dvh flex-1 flex-col">
      <SiteHeader tabBar={false} />
      <main className="flex-1" data-testid="provider-public-page">
        <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end lg:gap-12 lg:px-6 lg:pt-8">
          <div className="px-5 pt-3 lg:p-0"><div className={`relative ${p.photos[0] ? "aspect-[1/1.08]" : "h-[240px]"} overflow-hidden rounded-[20px] bg-muted text-white lg:h-auto lg:aspect-[4/5] lg:max-h-[640px]`} data-testid="detail-hero">
            <Cover src={publicImageUrl("product-photos", p.photos[0]?.path)} alt={p.photos[0]?.alt || `${p.name} 대표 사진`} service={tree.services.find((s) => s.name === p.category_name)?.slug} priority sizes="(min-width: 1024px) 560px, 100vw" />
            <InSiteBack href={withTrip("/providers", trip)} className="absolute top-3 left-3 rounded-full bg-white text-foreground" />
          </div></div>
          <div className="px-5 pt-6 lg:px-0 lg:pb-4">
            <section data-testid="provider-public-trust">
              <h1 className="flex items-center gap-2 break-keep"><span data-testid="provider-public-name">{p.name}</span><BadgeCheck role="img" aria-label="사업자 확인 완료" className="size-6 shrink-0 fill-[#2f6fd0] text-white" /></h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[16px]">{p.trust.avg != null ? <><Star aria-hidden className="size-[18px] fill-[#f0a92e] text-[#f0a92e]" />{p.trust.avg} <span className="text-muted-foreground">(후기 {p.trust.review_count}개)</span></> : <span className="text-muted-foreground">아직 후기가 없습니다</span>}<span className="text-muted-foreground">· 진행한 예약 {p.trust.completed}건</span></p>
              <p className="mt-1 text-[16px]">{p.category_name} · {VERIFICATION_LABEL[p.verification_level] ?? p.verification_level}</p>
            </section>
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-5 pb-14 lg:px-6">
          <nav aria-label="프로필 차례" className="tabs mt-7">
            {tabs.map((t, i) => <a key={t.href} href={t.href} aria-current={i === 0 ? "true" : undefined} className="tab">{t.label}</a>)}
          </nav>
          <section id="about" className="mt-7 max-w-3xl scroll-mt-20">
            {p.headline && <p className="text-[18px] leading-[1.7] font-medium break-keep">{p.headline}</p>}
            {p.bio && <p className="mt-3 max-w-2xl text-[16px] leading-[1.8] whitespace-pre-line text-muted-foreground">{p.bio}</p>}
            <dl className="mt-6 grid grid-cols-[5.5rem_1fr] gap-y-2 text-[16px]">
              <dt className="text-muted-foreground">활동 지역</dt><dd>{p.regions.length > 0 ? p.regions.join(", ") : "협의"}</dd>
              {p.services.length > 1 && <><dt className="text-muted-foreground">하는 일</dt><dd>{p.services.join(", ")}</dd></>}
              {p.events.length > 0 && <><dt className="text-muted-foreground">행사</dt><dd>{p.events.join(", ")}</dd></>}
              {p.style_tags.length > 0 && <><dt className="text-muted-foreground">스타일</dt><dd>{p.style_tags.join(", ")}</dd></>}
            </dl>
          </section>

          {p.portfolio.length + p.photos.length + p.videos.length > 0 && (
            <section id="portfolio" className="mt-12 scroll-mt-20" data-testid="provider-public-portfolio">
              <h2>포트폴리오</h2>
              <div className="max-w-2xl"><Portfolio name={p.name} videos={p.videos} photos={p.photos} links={p.portfolio} /></div>
            </section>
          )}

          <section id="products" className="mt-12 scroll-mt-20" data-testid="provider-public-products">
            <h2>예약할 수 있는 상품</h2>
            {p.products.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">상품을 준비하고 있습니다. 상품이 올라오면 날짜를 골라 예약을 요청할 수 있습니다.</p> : (
              <ul className="mt-4 border-b border-border lg:grid lg:grid-cols-2 lg:gap-x-10">
                {p.products.map((x) => (
                  <li key={x.slug}>
                    <Link href={withTrip(`/products/${x.slug}`, trip)} className="row h-full border-t border-border py-4" data-testid="provider-public-product">
                      <span className="min-w-0">
                        <span className="block text-[18px] leading-[1.4] font-semibold! tracking-[-0.03em] break-keep">{x.title}</span>
                        <span className="mt-1 block text-[16px] text-muted-foreground">{x.summary}</span>
                        {x.starting_price != null && <span className="price mt-1 block text-[16px] font-semibold! tabular-nums">{halls.has(x.slug) && "계약금 "}{formatShort(x.starting_price)}{x.price_type === "consult" ? " 상담" : halls.has(x.slug) ? "" : "부터"}</span>}
                      </span>
                      <Go />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.career && <section id="career" className="mt-12 max-w-2xl scroll-mt-20"><h2>경력</h2><p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{p.career}</p></section>}
        </div>
      </main>
      {p.products.length > 0 && (
        <StickyBar target="products" testId="provider-sticky-cta"><p className="serif truncate text-[20px]">{from != null ? `${formatShort(from)}부터` : ""}</p><a href="#products" className="btn btn-1 w-[52%] shrink-0">상품 고르기</a></StickyBar>
      )}
      <SiteFooter />
      {p.products.length > 0 && <div aria-hidden className="h-20 lg:hidden" />}
    </div>
  );
}
