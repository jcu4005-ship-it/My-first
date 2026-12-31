import Link from "next/link";
import { Star } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { Go } from "@/components/ui/go";
import { formatPrice } from "@/lib/format";
import { isHall } from "@/lib/products/hall-quote";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

const price = (p: PublicProductCard) => (p.starting_price != null ? `${isHall(p) ? "계약금 " : ""}${formatPrice(p.starting_price)}${p.price_type === "consult" ? " 상담" : isHall(p) ? "" : "~"}` : "");

/** 상품 목록. rail: 옆으로 넘기는 넓은 사진 줄, 아니면 격자 */
export function ProductList({ products, testId, rail = false }: { products: PublicProductCard[]; testId?: string; rail?: boolean }) {
  return (
    <ul className={rail ? "rail gap-4 px-5 lg:grid lg:grid-cols-3 lg:gap-x-6 lg:gap-y-10 lg:px-6" : "grid gap-y-10 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-3 lg:gap-y-14"} data-testid={testId}>
      {products.map((p) => (
        <li key={p.slug} className={rail ? "w-[80vw] max-w-[340px] lg:w-auto lg:max-w-none" : "min-w-0"}>
          <Link href={`/products/${p.slug}`} className="card block" data-testid="product-card" data-title={p.title}>
            <span className="relative block aspect-[4/3] overflow-hidden cover-box bg-muted">
              <Cover src={publicImageUrl("product-photos", p.cover_path)} alt={`${p.title} 대표 사진`} word={p.category_name} seed={p.slug} sizes="(min-width: 1024px) 370px, (min-width: 640px) 50vw, 92vw" />
            </span>
            <span className="mt-3 block text-[13px] text-muted-foreground">{p.provider_name} · {p.category_name}</span>
            <span className="mt-0.5 flex items-center gap-1"><span className="line-clamp-2 text-[17px] leading-[1.4] font-medium! tracking-[-0.03em] break-keep">{p.title}</span><Go /></span>
            <span className="mt-1 flex items-center gap-3">
              <span className="text-[16px] tabular-nums" data-testid="product-card-price">{price(p)}</span>
              {p.rating_avg != null && <span className="flex items-center gap-1 text-[14px]"><Star aria-hidden className="size-3.5 fill-[#f0a92e] text-[#f0a92e]" />{p.rating_avg} <span className="text-muted-foreground">({p.review_count})</span></span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
