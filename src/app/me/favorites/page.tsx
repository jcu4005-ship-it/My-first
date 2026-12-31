import type { Metadata } from "next";
import Link from "next/link";

import { BackLink } from "@/components/layout/back-link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { getHallSlugs, getMyFavorites } from "@/lib/products/public-queries";

export const metadata: Metadata = { title: "저장한 상품" };
export const instant = false;

export default async function FavoritesPage() {
  await requireActiveMember("/me/favorites");
  const items = await getMyFavorites();
  const halls = await getHallSlugs(items.map((f) => f.slug));
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="favorites-page">
        <BackLink href="/me" label="마이페이지" />
        <h1 className="mt-2">저장한 상품</h1>
        {items.length === 0 ? (
          <div className="mt-8 border-t border-border py-8" data-testid="favorites-empty">
            <p className="font-semibold">저장한 상품이 없어요</p>
            <Button asChild variant="outline" className="mt-4"><Link href="/products">상품 전체 보기</Link></Button>
          </div>
        ) : (
          <ul className="mt-7 border-b border-border">
            {items.map((f) => (
              <li key={f.slug}>
                <Link href={`/products/${f.slug}`} className="row border-t border-border py-4" data-testid="favorite-item">
                  <span className="min-w-0">
                    <span className="block text-[17px] leading-[1.4] font-semibold! tracking-[-0.035em] break-keep">{f.title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{f.provider_name} · {f.summary}</span>
                    {f.starting_price != null && <span className="mt-1.5 block text-[16px]">{halls.has(f.slug) ? `계약금 ${formatPrice(f.starting_price)}` : `${formatPrice(f.starting_price)}부터`}</span>}
                  </span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-6 text-xs text-muted-foreground">심사가 끝나 공개 중인 상품만 보여요. 판매가 중지된 상품은 목록에서 사라져요.</p>
      </main>
      <SiteFooter />
    </>
  );
}
