import type { Metadata } from "next";
import Link from "next/link";

import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { Cover } from "@/components/media/cover";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { eventNamer, nameOf } from "@/lib/categories/tree";
import { formatShort } from "@/lib/format";
import { getHallSlugs, getMyFavorites, getProductThumbs } from "@/lib/products/public-queries";

export const metadata: Metadata = { title: "저장한 상품" };
export const instant = false;

/** 저장한 상품을 직군별 후보로 모은다. 같은 직군이 둘 이상이면 나란히 비교한다 (D-071) */
export default async function FavoritesPage() {
  await requireActiveMember("/me/favorites");
  const items = await getMyFavorites();
  const slugs = items.map((f) => f.slug);
  const [halls, thumbs, tree] = await Promise.all([getHallSlugs(slugs), getProductThumbs(slugs), getCategoryTree()]);
  const name = eventNamer(tree, null); // 웨딩에서 부르는 이름으로 (J13)
  const groups = new Map<string, typeof items>();
  for (const f of items) { const s = thumbs.get(f.slug)?.service ?? ""; groups.set(s, [...(groups.get(s) ?? []), f]); }
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="favorites-page">
        <AppBar back="/me" title="저장한 상품" />
        {items.length === 0 ? (
          <EmptyPhoto testId="favorites-empty" photo="vase" at="50% 30%" title="마음에 드는 상품에 하트를 눌러 보세요"><p className="mt-2 text-[16px] break-keep text-muted-foreground">직군별로 모아 나란히 비교할 수 있습니다.</p><Link href="/providers" className="btn btn-1 mt-5">메이트 찾기</Link></EmptyPhoto>
        ) : (
          <>
            {[...groups].map(([service, rows]) => (
              <section key={service} className="pt-7 first-of-type:pt-3" data-testid="favorite-group" data-service={service}>
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <h2>{name(nameOf(tree.services, service)) || "그 밖의 상품"} 후보 {rows.length}</h2>
                  {rows.length > 1 && <Link href={`/me/compare?service=${service}`} className="btn" data-testid="compare-link">나란히 비교하기</Link>}
                </div>
                <ul className="mt-2 border-t border-foreground">
                  {rows.map((f) => (
                    <li key={f.slug} className="border-b border-border">
                      <Link href={`/products/${f.slug}`} className="row gap-4! py-3" data-testid="favorite-item">
                        <span className="relative block h-[88px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-muted"><Cover src={thumbs.get(f.slug)?.src} alt="" service={service} sizes="72px" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[18px] leading-[1.4] font-semibold! break-keep">{f.title}</span>
                          <span className="block truncate text-[16px] text-muted-foreground">{f.provider_name}</span>
                          {f.starting_price != null && <span className="price block text-[16px] font-semibold! tabular-nums">{halls.has(f.slug) ? `계약금 ${formatShort(f.starting_price)}` : `${formatShort(f.starting_price)}부터`}</span>}
                        </span>
                        <Go />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Link href={`/plan?${new URLSearchParams([["event", "wedding"], ...[...groups].filter(([s]) => s).flatMap(([s, rows]) => [["add", s], ["pin", rows[0].slug]])])}`} className="btn btn-1 mt-8 w-full" data-testid="favorites-to-plan">저장한 상품으로 행사 구성하기</Link>
            <p className="mt-3 text-[14px] leading-[1.6] break-keep text-muted-foreground">직군마다 가장 최근에 저장한 상품부터 넣고, 구성 화면에서 바꿀 수 있습니다. 판매가 중지된 상품은 목록에서 사라집니다.</p>
          </>
        )}
      </main>
    </>
  );
}
