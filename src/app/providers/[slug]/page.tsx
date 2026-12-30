import type { Metadata } from "next";
import Link from "next/link";

import { DetailHero } from "@/components/media/detail-hero";
import { PhotoStory } from "@/components/media/photo-story";
import { notFound } from "next/navigation";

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
  return { title: p ? p.name : "전문가" };
}

export default async function ProviderPublicPage({ params }: PageProps<"/providers/[slug]">) {
  const { slug } = await params;
  const p = await getPublicProvider(slug);
  if (!p) notFound();
  return (
    <>
      <SiteHeader tabBar={false} />
      <main className="flex-1" data-testid="provider-public-page">
        <DetailHero src={publicImageUrl("product-photos", p.photos[0]?.path)} alt={p.photos[0]?.alt || `${p.name} 대표 사진`} word={p.name} seed={p.slug} count={0} back="/providers" backLabel="전문가 찾기로 돌아가기" />
        <div className="mx-auto w-full max-w-6xl pb-10">
          <section className="plate" data-testid="provider-public-trust">
            <h1 className="break-keep" data-testid="provider-public-name">{p.name}</h1>
            <p className="mt-3 text-[15px] font-semibold">{p.category_name}, {VERIFICATION_LABEL[p.verification_level] ?? p.verification_level}</p>
            <p className="mt-0.5 text-[15px] text-muted-foreground">{`진행한 예약 ${p.trust.completed}건${p.trust.avg != null ? ` · 후기 평균 ${p.trust.avg}점 (${p.trust.review_count}개)` : " · 아직 후기가 없어요"}`}</p>
          </section>
          <div className="px-4 sm:px-6">
          <section className="mt-10 max-w-3xl">
            {p.headline && <p className="font-serif-kr text-[clamp(23px,6.6vw,36px)] leading-[1.55] break-keep">{p.headline}</p>}
            {p.bio && <p className="mt-5 max-w-2xl text-[16px] leading-[1.8] whitespace-pre-line">{p.bio}</p>}
            <dl className="mt-7 grid grid-cols-[5.5rem_1fr] gap-y-2 text-[15px]">
              <dt className="text-muted-foreground">활동 지역</dt><dd className="font-semibold">{p.regions.length > 0 ? p.regions.join(", ") : "협의"}</dd>
              {p.style_tags.length > 0 && <><dt className="text-muted-foreground">스타일</dt><dd className="font-semibold">{p.style_tags.join(", ")}</dd></>}
            </dl>
          </section>

          <section id="products" className="mt-16 scroll-mt-20" data-testid="provider-public-products">
            <h2 className="text-[clamp(28px,8vw,44px)]!">예약할 수 있는 상품</h2>
            {p.products.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">공개된 상품이 아직 없어요.</p> : (
              <ul className="mt-6 flex flex-col gap-9">
                {p.products.map((x) => (
                  <li key={x.slug}>
                    <Link href={`/products/${x.slug}`} className="group block max-w-3xl" data-testid="provider-public-product">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <span className="text-[22px] leading-[1.3] font-bold tracking-[-0.035em] break-keep group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4 sm:text-[28px]">{x.title}</span>
                        {x.starting_price != null && <span className="text-[20px] font-extrabold tabular-nums">{formatPrice(x.starting_price)}<span className="ml-1 text-sm font-medium">{x.price_type === "consult" ? "상담" : "부터"}</span></span>}
                      </span>
                      <span className="mt-1.5 block text-[15px] text-muted-foreground">{x.summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(p.photos.length > 1 || p.portfolio.length > 0) && (
            <section id="photos" className="mt-16 scroll-mt-20" data-testid="provider-public-portfolio">
              <h2 className="text-[clamp(28px,8vw,44px)]!">작업</h2>
              {p.photos.length > 1 && <PhotoStory className="mt-6" photos={p.photos.slice(1).map((f, i) => ({ url: publicImageUrl("product-photos", f.path), alt: f.alt || `${p.name} 작업 사진 ${i + 2}` }))} />}
              {p.portfolio.length > 0 && (
                <ul className="mt-6 flex flex-col gap-3 text-[17px]">
                  {p.portfolio.map((i, n) => (
                    <li key={n}><a href={i.url} target="_blank" rel="noopener noreferrer" className="font-bold underline decoration-2 underline-offset-[6px]">{i.title || i.url}</a>{i.caption ? <span className="text-muted-foreground"> {i.caption}</span> : null}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {p.career && <section className="mt-16 max-w-2xl"><h2>경력</h2><p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{p.career}</p></section>}
          </div>
        </div>
      </main>
      {p.products.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 bg-[#1b2636] pb-[env(safe-area-inset-bottom)] lg:hidden" data-testid="provider-sticky-cta">
          <a href="#products" className="flex h-16 items-center justify-center text-[17px] font-bold text-white">상품 고르기</a>
        </div>
      )}
      <SiteFooter />
      {p.products.length > 0 && <div aria-hidden className="h-16 lg:hidden" />}
    </>
  );
}
