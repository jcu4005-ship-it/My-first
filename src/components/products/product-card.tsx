import Link from "next/link";

import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";
import { formatPrice } from "@/lib/format";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

/** 상품 카드: 대표 사진 · 상품명 · 한 줄 소개 · 사업자 · 시작가. 사진이 없으면 사진 같은 장면(빛망울)에 상품명 */
export function ProductCard({ product }: { product: PublicProductCard }) {
  const cover = publicImageUrl("product-photos", product.cover_path);
  return (
    <Link href={`/products/${product.slug}`} className="group flex h-full flex-col" data-testid="product-card" data-title={product.title}>
      <span className="lift-sm relative block aspect-[4/3] overflow-hidden rounded-md bg-muted">
        <Photo src={cover} alt={`${product.title} 대표 사진`} sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" className="transition-transform duration-500 group-hover:scale-[1.03]"
          fallback={<><Scene seed={product.slug} /><span aria-hidden className="absolute inset-x-0 bottom-0 z-10 p-4 font-display text-lg leading-tight font-medium break-keep text-white [text-shadow:0_2px_14px_rgba(0,0,0,.5)]">{product.title}</span></>} />
      </span>
      <span className="mt-3 flex min-w-0 flex-col gap-1">
        <span className="text-xs text-muted-foreground">{product.category_name}{product.event_type_name ? ` · ${product.event_type_name}` : ""}</span>
        <span className="font-display text-[18px] font-medium tracking-[-0.02em] group-hover:underline group-hover:underline-offset-4">{product.title}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{product.summary}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
          <span className="text-muted-foreground">{product.provider_name}</span>
          <span className="text-xs text-muted-foreground">· 사업자 확인</span>
        </span>
        {product.starting_price != null && (
          <span className="mt-1 text-[15px] font-bold" data-testid="product-card-price">{formatPrice(product.starting_price)}<span className="ml-1 text-xs font-normal text-muted-foreground">부터</span></span>
        )}
      </span>
    </Link>
  );
}
