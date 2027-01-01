import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";

import { AppBar } from "@/components/layout/app-bar";
import { Cover } from "@/components/media/cover";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { SiteHeader } from "@/components/site-header";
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
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3">
            {items.map((f) => {
              const t = thumbs.get(f.slug);
              return (
                <li key={f.slug} className="min-w-0">
                  <Link href={`/products/${f.slug}`} className="card block" data-testid="favorite-item">
                    <span className="relative block aspect-square overflow-hidden rounded-[20px] bg-muted">
                      <Cover src={t?.src} alt="" service={t?.service} sizes="(min-width: 640px) 220px, 50vw" />
                      <span aria-hidden className="absolute right-2.5 bottom-2.5 grid size-9 place-items-center rounded-full bg-white text-[var(--brand)]"><Heart className="size-5 fill-current" /></span>
                    </span>
                    <span className="mt-2.5 line-clamp-2 text-[16px] leading-[1.4] font-semibold! break-keep">{f.title}</span>
                    <span className="mt-0.5 block truncate text-[14px] text-muted-foreground">{f.provider_name}</span>
                    {f.starting_price != null && <span className="mt-1 block text-[16px] font-semibold! text-[var(--brand)]">{halls.has(f.slug) ? `계약금 ${formatPrice(f.starting_price)}` : `${formatPrice(f.starting_price)}부터`}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {items.length > 0 && <p className="mt-6 text-xs text-muted-foreground">심사가 끝나 공개 중인 상품만 보여요. 판매가 중지된 상품은 목록에서 사라져요.</p>}
      </main>
    </>
  );
}
