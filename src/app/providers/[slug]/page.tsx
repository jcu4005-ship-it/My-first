import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BadgeCheck, Star } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { PhotoStrip } from "@/components/media/detail-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { formatPrice } from "@/lib/format";
import { getPublicProvider } from "@/lib/products/public-queries";
import { VERIFICATION_LABEL } from "@/lib/providers/queries";
import { publicImageUrl } from "@/lib/storage/images";

export const instant = false;

export async function generateMetadata({ params }: PageProps<"/providers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicProvider(slug);
  return { title: p ? p.name : "메이트" };
}

export default async function ProviderPublicPage({ params }: PageProps<"/providers/[slug]">) {
  const { slug } = await params;
  const p = await getPublicProvider(slug);
  if (!p) notFound();
  const tabs = [
    { href: "#about", label: "소개" },
    { href: "#products", label: "상품" },
    ...(p.portfolio.length > 0 ? [{ href: "#portfolio", label: "포트폴리오" }] : []),
    ...(p.career ? [{ href: "#career", label: "경력" }] : []),
  ];
  const from = p.products.map((x) => x.starting_price).filter((v): v is number => v != null).sort((a, b) => a - b)[0];
  return (
    <div className="theme-blue dark-page flex min-h-dvh flex-1 flex-col">
      <SiteHeader tabBar={false} />
      <main className="flex-1" data-testid="provider-public-page">
        <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end lg:gap-12 lg:px-6 lg:pt-8">
          <div className="relative aspect-[1/1.08] overflow-hidden bg-[#2c231f] lg:aspect-[4/5] lg:max-h-[640px] lg:rounded-2xl" data-testid="detail-hero">
            <Cover src={publicImageUrl("product-photos", p.photos[0]?.path)} alt={p.photos[0]?.alt || `${p.name} 대표 사진`} word={p.name} seed={p.slug} priority sizes="(min-width: 1024px) 560px, 100vw" />
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-[#1c1512] to-transparent lg:hidden" />
            <Link href="/providers" aria-label="메이트 찾기로 돌아가기" className="absolute top-3 left-3 flex size-11 items-center justify-center rounded-full bg-[#1c1512]/60 text-white"><ArrowLeft aria-hidden className="size-5" /></Link>
          </div>
          <div className="relative -mt-14 px-5 lg:mt-0 lg:px-0 lg:pb-4">
            <section data-testid="provider-public-trust">
              <h1 className="flex items-center gap-2 break-keep"><span data-testid="provider-public-name">{p.name}</span><BadgeCheck role="img" aria-label="사업자 확인 완료" className="size-6 shrink-0 fill-[#2f6fd0] text-white" /></h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[15px]">{p.trust.avg != null ? <><Star aria-hidden className="size-[18px] fill-[#f0a92e] text-[#f0a92e]" />{p.trust.avg} <span className="text-muted-foreground">(후기 {p.trust.review_count}개)</span></> : <span className="text-muted-foreground">아직 후기가 없어요</span>}<span className="text-muted-foreground">· 진행한 예약 {p.trust.completed}건</span></p>
              <p className="mt-1 text-[15px]">{p.category_name} · {VERIFICATION_LABEL[p.verification_level] ?? p.verification_level}</p>
            </section>
            {p.photos.length > 1 && <PhotoStrip className="-mx-5 mt-5 px-5 lg:mx-0 lg:px-0" photos={p.photos.slice(1).map((f, i) => ({ url: publicImageUrl("product-photos", f.path), alt: f.alt || `${p.name} 작업 사진 ${i + 2}` }))} />}
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-5 pb-14 lg:px-6">
          <nav aria-label="프로필 차례" className="mt-7 flex gap-7 border-b border-border text-[15px]">
            {tabs.map((t, i) => <a key={t.href} href={t.href} className={`-mb-px flex min-h-11 items-center border-b-2 ${i === 0 ? "border-white font-semibold" : "border-transparent text-muted-foreground hover:text-white"}`}>{t.label}</a>)}
          </nav>
          <section id="about" className="mt-7 max-w-3xl scroll-mt-20">
            {p.headline && <p className="text-[18px] leading-[1.7] font-medium break-keep">{p.headline}</p>}
            {p.bio && <p className="mt-3 max-w-2xl text-[15.5px] leading-[1.8] whitespace-pre-line text-[#e3d8d2]">{p.bio}</p>}
            <dl className="mt-6 grid grid-cols-[5.5rem_1fr] gap-y-2 text-[15px]">
              <dt className="text-muted-foreground">활동 지역</dt><dd>{p.regions.length > 0 ? p.regions.join(", ") : "협의"}</dd>
              {p.services.length > 1 && <><dt className="text-muted-foreground">하는 일</dt><dd>{p.services.join(", ")}</dd></>}
              {p.events.length > 0 && <><dt className="text-muted-foreground">행사</dt><dd>{p.events.join(", ")}</dd></>}
              {p.style_tags.length > 0 && <><dt className="text-muted-foreground">스타일</dt><dd>{p.style_tags.join(", ")}</dd></>}
            </dl>
          </section>

          <section id="products" className="mt-12 scroll-mt-20" data-testid="provider-public-products">
            <h2>예약할 수 있는 상품</h2>
            {p.products.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">공개된 상품이 아직 없어요.</p> : (
              <ul className="mt-4 grid gap-3 lg:grid-cols-2">
                {p.products.map((x) => (
                  <li key={x.slug}>
                    <Link href={`/products/${x.slug}`} className="group block h-full rounded-2xl bg-card p-5" data-testid="provider-public-product">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <span className="text-[17px] leading-[1.4] font-semibold tracking-[-0.03em] break-keep group-hover:underline group-hover:group-hover:underline-offset-4">{x.title}</span>
                        {x.starting_price != null && <span className="text-[17px] font-semibold tabular-nums">{formatPrice(x.starting_price)}<span className="ml-1 text-sm font-medium">{x.price_type === "consult" ? "상담" : "부터"}</span></span>}
                      </span>
                      <span className="mt-1.5 block text-[15px] text-muted-foreground">{x.summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.portfolio.length > 0 && (
            <section id="portfolio" className="mt-12 scroll-mt-20" data-testid="provider-public-portfolio">
              <h2>포트폴리오</h2>
              <ul className="mt-4 flex flex-col gap-3 text-[16px]">
                {p.portfolio.map((i, n) => (
                  <li key={n}><a href={i.url} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">{i.title || i.url}</a>{i.caption ? <span className="text-muted-foreground"> {i.caption}</span> : null}</li>
                ))}
              </ul>
            </section>
          )}
          {p.career && <section id="career" className="mt-12 max-w-2xl scroll-mt-20"><h2>경력</h2><p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{p.career}</p></section>}
        </div>
      </main>
      {p.products.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 bg-[#1c1512] pb-[env(safe-area-inset-bottom)] lg:hidden" data-testid="provider-sticky-cta">
          <div className="flex h-[78px] items-center justify-between gap-4 px-5"><p className="truncate text-[17px] font-medium">{from != null ? `${formatPrice(from)} ~` : ""}</p><a href="#products" className="flex h-[54px] w-[56%] shrink-0 items-center justify-center rounded-full bg-[#f3d9cf] text-[16px] font-semibold text-[#1c1512]">예약하기</a></div>
        </div>
      )}
      <SiteFooter />
      {p.products.length > 0 && <div aria-hidden className="h-20 bg-[#1c1512] lg:hidden" />}
    </div>
  );
}
