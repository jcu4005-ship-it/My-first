import type { Metadata } from "next";
import Link from "next/link";

import { Scene } from "@/components/media/scene";
import { notFound } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { formatPrice } from "@/lib/format";
import { getPublicProvider } from "@/lib/products/public-queries";
import { VERIFICATION_LABEL } from "@/lib/providers/queries";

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
      <SiteHeader />
      <main className="flex-1" data-testid="provider-public-page">
        <section data-dark className="relative isolate overflow-hidden bg-[#3a2a22] px-4 pt-10 pb-24 text-white sm:px-6 sm:pt-16 sm:pb-28">
          <Scene seed={p.slug ?? p.name} className="-z-10" figure={false} />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/30 to-black/20" />
          <div className="mx-auto w-full max-w-5xl">
            <Link href="/products" className="block text-sm text-white/85 hover:underline">← 행사 상품</Link>
            <p className="mt-6 inline-flex rounded-full bg-white/15 px-3 py-1 text-sm text-white backdrop-blur">{p.category_name} · {VERIFICATION_LABEL[p.verification_level] ?? p.verification_level}</p>
            <h1 className="mt-3 font-display text-[36px] leading-[1.2] font-light tracking-[-0.03em] break-keep sm:text-[60px]" data-testid="provider-public-name">{p.name}</h1>
            {p.headline && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-white/90">{p.headline}</p>}
          </div>
        </section>

        <div className="relative z-10 mx-auto -mt-12 w-full max-w-5xl px-4 pb-16 sm:px-6">
          <section className="grid gap-4 rounded-[22px] bg-white p-6 shadow-[0_30px_60px_-24px_rgba(40,25,10,.4)] sm:grid-cols-3 sm:p-8" data-testid="provider-public-trust">
            <p className="sm:col-span-3 sr-only">{`진행한 예약 ${p.trust.completed}건${p.trust.avg != null ? ` · 후기 평균 ${p.trust.avg}점 (${p.trust.review_count}개)` : " · 아직 후기가 없어요"}`}</p>
            <div aria-hidden><p className="font-display text-[40px] leading-none font-light text-clay">{p.trust.completed}<span className="ml-1 text-[16px] text-muted-foreground">건</span></p><p className="mt-2 text-sm text-muted-foreground">진행한 예약</p></div>
            <div aria-hidden><p className="font-display text-[40px] leading-none font-light text-clay">{p.trust.avg != null ? p.trust.avg : "-"}<span className="ml-1 text-[16px] text-muted-foreground">점</span></p><p className="mt-2 text-sm text-muted-foreground">{p.trust.avg != null ? `후기 ${p.trust.review_count}개` : "아직 후기가 없어요"}</p></div>
            <div aria-hidden><p className="text-[17px] font-semibold">{p.regions.length > 0 ? p.regions.join(", ") : "지역 협의"}</p><p className="mt-2 text-sm text-muted-foreground">활동 지역</p></div>
          </section>

          <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0">
              {p.bio && <section><h2>소개</h2><p className="mt-3 whitespace-pre-line text-[16px] leading-relaxed">{p.bio}</p></section>}
              {p.career && <section className="mt-10"><h2>경력</h2><p className="mt-3 whitespace-pre-line text-[16px] leading-relaxed">{p.career}</p></section>}
              {p.portfolio.length > 0 && (
                <section className="mt-10" data-testid="provider-public-portfolio">
                  <h2>포트폴리오</h2>
                  <ul className="mt-3 flex flex-col gap-2 text-[15px]">
                    {p.portfolio.map((i, n) => (
                      <li key={n}><a href={i.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{i.title || i.url}</a>{i.caption ? <span className="text-muted-foreground"> — {i.caption}</span> : null}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <section data-testid="provider-public-products">
              <h2>진행 중인 상품</h2>
              {p.products.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">공개된 상품이 아직 없어요.</p> : (
                <ul className="mt-4 flex flex-col gap-4">
                  {p.products.map((x) => (
                    <li key={x.slug}>
                      <Link href={`/products/${x.slug}`} className="lift-sm block rounded-[18px] bg-white p-5" data-testid="provider-public-product">
                        <span className="font-display text-[19px]">{x.title}</span>
                        <span className="mt-1 block text-sm text-muted-foreground">{x.summary}</span>
                        {x.starting_price != null && <span className="mt-2 block text-[15px] font-bold">{formatPrice(x.starting_price)}<span className="ml-1 text-xs font-normal text-muted-foreground">부터</span></span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
