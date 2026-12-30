import Link from "next/link";

import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";
import { formatPrice } from "@/lib/format";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

/** 상품 타일: 큰 대표 사진 아래에 이름 · 후기 · 가격. 사진이 없으면 단색 자리 */
export function ProductCard({ product }: { product: PublicProductCard }) {
  const cover = publicImageUrl("product-photos", product.cover_path);
  return (
    <Link href={`/products/${product.slug}`} className="group flex h-full flex-col" data-testid="product-card" data-title={product.title}>
      <span className="relative block aspect-square overflow-hidden rounded-xl bg-muted">
        <Photo src={cover} alt={`${product.title} 대표 사진`} sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw" fallback={<Scene seed={product.slug} />} />
      </span>
      <span className="mt-2.5 flex min-w-0 flex-col gap-0.5 px-0.5">
        <span className="line-clamp-2 text-[15px] leading-snug font-semibold break-keep group-hover:underline group-hover:underline-offset-4">{product.title}</span>
        <span className="truncate text-[13px] text-muted-foreground">{product.provider_name} · {product.category_name}</span>
        <span className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-2">
          {product.starting_price != null && (
            <span className="text-[15px] font-bold" data-testid="product-card-price">{formatPrice(product.starting_price)}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{product.price_type === "consult" ? "상담" : "부터"}</span></span>
          )}
          {product.rating_avg != null && <span className="text-[13px]">★ {product.rating_avg} <span className="text-muted-foreground">({product.review_count})</span></span>}
        </span>
      </span>
    </Link>
  );
}
