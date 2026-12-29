import type { Metadata } from "next";
import Link from "next/link";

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
  return (
    <>
      <SiteHeader tabBar={false} />
      <main className="flex-1" data-testid="provider-public-page">
        <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
          <Link href="/providers" className="text-sm text-muted-foreground">← 전문가 찾기</Link>
          <section className="mt-5 grid gap-6 sm:grid-cols-[240px_1fr] sm:gap-10">
            <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-muted sm:aspect-square">
              <Photo src={publicImageUrl("product-photos", p.photos[0]?.path)} alt={p.photos[0]?.alt || `${p.name} 대표 사진`} priority sizes="(min-width: 640px) 240px, 100vw" fallback={<Scene seed={p.slug} />} />
            </span>
            <div className="min-w-0 self-center" data-testid="provider-public-trust">
              <p className="text-sm text-muted-foreground">{p.category_name} · {VERIFICATION_LABEL[p.verification_level] ?? p.verification_level}</p>
              <h1 className="mt-1 font-display break-keep" data-testid="provider-public-name">{p.name}</h1>
              {p.headline && <p className="mt-2 text-[16px] leading-relaxed">{p.headline}</p>}
              <p className="mt-4 text-[15px]">{`진행한 예약 ${p.trust.completed}건${p.trust.avg != null ? ` · 후기 평균 ${p.trust.avg}점 (${p.trust.review_count}개)` : " · 아직 후기가 없어요"}`}</p>
              <p className="mt-1 text-[15px] text-muted-foreground">활동 지역: {p.regions.length > 0 ? p.regions.join(", ") : "협의"}</p>
              {p.style_tags.length > 0 && <p className="mt-1 text-[15px] text-muted-foreground">스타일: {p.style_tags.join(", ")}</p>}
            </div>
          </section>

          <section id="products" className="mt-12 scroll-mt-20" data-testid="provider-public-products">
            <h2>예약할 수 있는 상품</h2>
            {p.products.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">공개된 상품이 아직 없어요.</p> : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {p.products.map((x) => (
                  <li key={x.slug}>
                    <Link href={`/products/${x.slug}`} className="flex h-full gap-4 rounded-xl border border-border bg-white p-4 hover:border-[#193b63]" data-testid="provider-public-product">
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
            <section className="mt-12" data-testid="provider-public-portfolio">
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
          {p.bio && <section className="mt-12 max-w-2xl"><h2>소개</h2><p className="mt-3 text-[16px] leading-relaxed whitespace-pre-line">{p.bio}</p></section>}
          {p.career && <section className="mt-10 max-w-2xl"><h2>경력</h2><p className="mt-3 text-[16px] leading-relaxed whitespace-pre-line">{p.career}</p></section>}
        </div>
      </main>
      {p.products.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden" data-testid="provider-sticky-cta">
          <a href="#products" className="mx-auto flex h-12 max-w-lg items-center justify-center rounded-full bg-[#193b63] text-[16px] font-semibold text-white">상품 선택하기</a>
        </div>
      )}
      <SiteFooter />
      {p.products.length > 0 && <div aria-hidden className="h-20 lg:hidden" />}
    </>
  );
}
