import type { Metadata } from "next";
import Link from "next/link";

import { AppBar } from "@/components/layout/app-bar";
import { Thumb } from "@/components/media/thumb";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { getHallSlugs, getProductThumbs, getMyFavorites } from "@/lib/products/public-queries";

export const metadata: Metadata = { title: "저장한 상품" };
export const instant = false;

export default async function FavoritesPage() {
  await requireActiveMember("/me/favorites");
  const items = await getMyFavorites();
  const slugs = items.map((f) => f.slug);
  const [halls, thumbs] = await Promise.all([getHallSlugs(slugs), getProductThumbs(slugs)]);
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="favorites-page">
        <AppBar back="/me" title="저장한 상품" />
        {items.length === 0 ? (
          <EmptyPhoto testId="favorites-empty" photo="vase" at="50% 30%" title="마음에 드는 상품에 하트를 눌러 보세요"><Link href="/providers" className="btn btn-1 mt-5">메이트 찾기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-7 border-b border-border">
            {items.map((f) => (
              <li key={f.slug}>
                <Link href={`/products/${f.slug}`} className="row gap-4! border-t border-border py-4" data-testid="favorite-item">
                  <Thumb {...thumbs.get(f.slug)} size={104} />
                  <span className="min-w-0 flex-1">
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
        {items.length > 0 && <p className="mt-6 text-xs text-muted-foreground">심사가 끝나 공개 중인 상품만 보여요. 판매가 중지된 상품은 목록에서 사라져요.</p>}
      </main>
    </>
  );
}
