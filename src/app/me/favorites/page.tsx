import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { getMyFavorites } from "@/lib/products/public-queries";

export const metadata: Metadata = { title: "관심 상품" };
export const instant = false;

export default async function FavoritesPage() {
  await requireActiveMember("/me/favorites");
  const items = await getMyFavorites();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="favorites-page">
        <Link href="/me" className="text-sm text-muted-foreground">← 마이페이지</Link>
        <h1 className="mt-4">관심 상품</h1>
        {items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="favorites-empty">
            <p className="font-semibold">저장한 상품이 없어요</p>
            <Button asChild variant="outline" className="mt-4"><Link href="/products">행사 상품 보기</Link></Button>
          </div>
        ) : (
          <ul className="mt-7 flex flex-col gap-3">
            {items.map((f) => (
              <li key={f.slug}>
                <Link href={`/products/${f.slug}`} className="group block rounded-2xl bg-white p-5" data-testid="favorite-item">
                  <span className="text-[17px] leading-[1.4] font-semibold tracking-[-0.035em] break-keep group-hover:underline group-hover:group-hover:underline-offset-4">{f.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{f.provider_name} · {f.summary}</span>
                  {f.starting_price != null && <span className="mt-1.5 block text-[16px] font-semibold">{formatPrice(f.starting_price)}부터</span>}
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
