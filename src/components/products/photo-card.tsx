import Link from "next/link";

import { HeroPhoto } from "@/components/media/hero-photo";
import { formatPrice } from "@/lib/format";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

/** 홈의 큰 사진 카드: 사진 위에 상품 이름·후기·가격 */
export function PhotoCard({ product: p }: { product: PublicProductCard }) {
  return (
    <Link href={`/products/${p.slug}`} data-dark className="relative flex aspect-[16/10] flex-col justify-end overflow-hidden rounded-2xl p-4 text-white sm:p-5" data-testid="photo-card">
      <HeroPhoto soft src={publicImageUrl("product-photos", p.cover_path)} alt="" sizes="(min-width: 640px) 380px, 82vw" />
      <span className="relative line-clamp-2 text-[17px] leading-snug font-semibold break-keep">{p.title}</span>
      <span className="relative mt-1 text-[14px]">
        {p.rating_avg != null ? `★ ${p.rating_avg} (${p.review_count}) · ` : ""}{p.provider_name}{p.starting_price != null ? ` · ${formatPrice(p.starting_price)}${p.price_type === "consult" ? " 상담" : "부터"}` : ""}
      </span>
    </Link>
  );
}
