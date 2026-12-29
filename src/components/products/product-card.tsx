import Link from "next/link";

import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";
import { formatPrice } from "@/lib/format";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

/** 상품 한 줄(목록형): 왼쪽 대표 사진 · 오른쪽 분야 / 상품명 / 시작가 / 사업자. 사진이 없으면 단색 자리 */
export function ProductCard({ product }: { product: PublicProductCard }) {
  const cover = publicImageUrl("product-photos", product.cover_path);
  return (
    <Link href={`/products/${product.slug}`} className="group flex gap-4 py-4" data-testid="product-card" data-title={product.title}>
      <span className="relative block size-[104px] shrink-0 overflow-hidden rounded-xl bg-muted sm:size-[132px]">
        <Photo src={cover} alt={`${product.title} 대표 사진`} sizes="132px" fallback={<Scene seed={product.slug} />} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <span className="truncate text-xs text-muted-foreground">{product.category_name}{product.event_type_name ? ` · ${product.event_type_name}` : ""}</span>
        <span className="line-clamp-2 text-[16px] leading-snug font-semibold break-keep group-hover:underline group-hover:underline-offset-4">{product.title}</span>
        {product.starting_price != null && (
          <span className="text-[17px] font-bold" data-testid="product-card-price">{formatPrice(product.starting_price)}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{product.price_type === "consult" ? "상담" : "부터"}</span></span>
        )}
        <span className="truncate text-sm text-muted-foreground">{product.provider_name} {product.rating_avg != null ? <span>· ★ {product.rating_avg} ({product.review_count})</span> : <span className="text-xs">· 사업자 확인</span>}</span>
      </span>
    </Link>
  );
}
