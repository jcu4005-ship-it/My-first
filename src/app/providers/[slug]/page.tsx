import type { Metadata } from "next";
import Link from "next/link";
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
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-public-page">
        <Link href="/products" className="text-sm text-muted-foreground">← 행사 상품</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl" data-testid="provider-public-name">{p.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{p.category_name} · {VERIFICATION_LABEL[p.verification_level] ?? p.verification_level}</p>
        {p.headline && <p className="mt-3">{p.headline}</p>}
        <section className="mt-6 border p-4 text-sm" data-testid="provider-public-trust">
          <p>진행한 예약 {p.trust.completed}건{p.trust.avg != null ? ` · 후기 평균 ${p.trust.avg}점 (${p.trust.review_count}개)` : " · 아직 후기가 없어요"}</p>
          {p.regions.length > 0 && <p className="mt-1 text-muted-foreground">활동 지역: {p.regions.join(", ")}</p>}
        </section>
        {p.bio && <section className="mt-6"><h2 className="font-semibold">소개</h2><p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{p.bio}</p></section>}
        {p.career && <section className="mt-6"><h2 className="font-semibold">경력</h2><p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{p.career}</p></section>}
        {p.portfolio.length > 0 && (
          <section className="mt-6" data-testid="provider-public-portfolio">
            <h2 className="font-semibold">포트폴리오</h2>
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {p.portfolio.map((i, n) => (
                <li key={n}><a href={i.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{i.title || i.url}</a>{i.caption ? <span className="text-muted-foreground"> — {i.caption}</span> : null}</li>
              ))}
            </ul>
          </section>
        )}
        <section className="mt-8" data-testid="provider-public-products">
          <h2 className="font-semibold">진행 중인 상품</h2>
          {p.products.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">공개된 상품이 아직 없어요.</p> : (
            <ul className="mt-3 flex flex-col gap-3">
              {p.products.map((x) => (
                <li key={x.slug}>
                  <Link href={`/products/${x.slug}`} className="block border p-4 hover:border-foreground" data-testid="provider-public-product">
                    <span className="font-semibold">{x.title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{x.summary}</span>
                    {x.starting_price != null && <span className="mt-1 block text-sm">{formatPrice(x.starting_price)}부터</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
