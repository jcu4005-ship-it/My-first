import type { Metadata } from "next";
import Link from "next/link";

import { BadgeCheck } from "lucide-react";

import { DetailHero } from "@/components/media/detail-hero";
import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";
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
  const tabs = [["intro", "소개"], ["products", "상품"], ...(p.photos.length + p.portfolio.length > 0 ? [["portfolio", "포트폴리오"]] : []), ...(p.career ? [["career", "경력"]] : [])];
  return (
    <>
      <SiteHeader tabBar={false} />
      <main className="flex-1" data-testid="provider-public-page">
        <DetailHero src={publicImageUrl("product-photos", p.photos[0]?.path)} alt={p.photos[0]?.alt || `${p.name} 대표 사진`} seed={p.slug} count={p.photos.length} back="/providers" backLabel="전문가 찾기로 돌아가기" />
        <div className="detail-sheet"><div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
          <section className="flex items-start gap-4" data-testid="provider-public-trust">
            <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#1b2636] font-display text-2xl text-white">{p.name.slice(0, 1)}</span>
            <div className="min-w-0">
              <h1 className="font-sans! text-[21px]! leading-snug! font-semibold! break-keep sm:text-[26px]!" data-testid="provider-public-name">{p.name}</h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground"><BadgeCheck aria-hidden className="size-4 text-[#1b2636]" />{VERIFICATION_LABEL[p.verification_level] ?? p.verification_level} · {p.category_name}</p>
              <p className="mt-2 text-[15px]">{p.trust.avg != null && <span aria-hidden>★ </span>}{`진행한 예약 ${p.trust.completed}건${p.trust.avg != null ? ` · 후기 평균 ${p.trust.avg}점 (${p.trust.review_count}개)` : " · 아직 후기가 없어요"}`}</p>
            </div>
          </section>
          <nav aria-label="프로필 안에서 이동" className="no-scrollbar mt-5 flex gap-7 overflow-x-auto border-b border-border text-[15px]">
            {tabs.map(([id, label], i) => <a key={id} href={`#${id}`} className={`inline-flex h-12 shrink-0 items-center border-b-2 ${i === 0 ? "border-[#1b2636] font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</a>)}
          </nav>
          <section id="intro" className="mt-6 max-w-2xl scroll-mt-20">
            {p.headline && <p className="text-[18px] leading-relaxed font-semibold break-keep">{p.headline}</p>}
            {p.bio && <p className="mt-2 text-[16px] leading-relaxed whitespace-pre-line text-muted-foreground">{p.bio}</p>}
            <p className="mt-4 text-[15px]">활동 지역: {p.regions.length > 0 ? p.regions.join(", ") : "협의"}</p>
            {p.style_tags.length > 0 && <ul aria-label="스타일" className="mt-3 flex flex-wrap gap-1.5">{p.style_tags.map((t) => <li key={t} className="rounded-full bg-muted px-3 py-1 text-[13px]">{t}</li>)}</ul>}
          </section>

          <section id="products" className="mt-12 scroll-mt-20" data-testid="provider-public-products">
            <h2>예약할 수 있는 상품</h2>
            {p.products.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">공개된 상품이 아직 없어요.</p> : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {p.products.map((x) => (
                  <li key={x.slug}>
                    <Link href={`/products/${x.slug}`} className="flex h-full gap-4 rounded-xl border border-border bg-white p-4 hover:border-[#1b2636]" data-testid="provider-public-product">
                      <span className="relative block size-[88px] shrink-0 overflow-hidden rounded-lg bg-muted"><Photo src={publicImageUrl("product-photos", x.cover_path)} alt="" sizes="88px" fallback={<Scene seed={x.slug} />} /></span>
                      <span className="min-w-0">
                        <span className="block font-semibold break-keep">{x.title}</span>
                        <span className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{x.summary}</span>
                        {x.starting_price != null && <span className="mt-1.5 block font-bold">{formatPrice(x.starting_price)}<span className="ml-1 text-xs font-normal text-muted-foreground">{x.price_type === "consult" ? "상담" : "부터"}</span></span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(p.photos.length > 0 || p.portfolio.length > 0) && (
            <section id="portfolio" className="mt-12 scroll-mt-20" data-testid="provider-public-portfolio">
              <h2>포트폴리오</h2>
              {p.photos.length > 0 && (
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                  {p.photos.map((f, i) => (
                    <li key={f.path} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted"><Photo src={publicImageUrl("product-photos", f.path)} alt={f.alt || `${p.name} 작업 사진 ${i + 1}`} sizes="(min-width: 640px) 320px, 50vw" fallback={null} /></li>
                  ))}
                </ul>
              )}
              {p.portfolio.length > 0 && (
                <ul className="mt-4 flex flex-col gap-2 text-[15px]">
                  {p.portfolio.map((i, n) => (
                    <li key={n}><a href={i.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{i.title || i.url}</a>{i.caption ? <span className="text-muted-foreground"> {i.caption}</span> : null}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {p.career && <section id="career" className="mt-12 max-w-2xl scroll-mt-20"><h2>경력</h2><p className="mt-3 text-[16px] leading-relaxed whitespace-pre-line">{p.career}</p></section>}
        </div></div>
      </main>
      {p.products.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden" data-testid="provider-sticky-cta">
          <a href="#products" className="mx-auto flex h-12 max-w-lg items-center justify-center rounded-full bg-[#1b2636] text-[16px] font-semibold text-white">상품 선택하기</a>
        </div>
      )}
      <SiteFooter />
      {p.products.length > 0 && <div aria-hidden className="h-20 lg:hidden" />}
    </>
  );
}
