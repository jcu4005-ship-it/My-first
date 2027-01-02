import Link from "next/link";
import { Star } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { formatShort } from "@/lib/format";
import { isHall } from "@/lib/products/hall-quote";
import { withTrip, type Trip } from "@/lib/trip";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

const price = (p: PublicProductCard) => (p.starting_price != null ? `${isHall(p) ? "계약금 " : ""}${formatShort(p.starting_price)}${p.price_type === "consult" ? " 상담" : isHall(p) ? "" : "부터"}` : "");

/** 상품 목록. rail: 옆으로 넘기는 넓은 사진 줄, 아니면 격자 */
export function ProductList({ products, testId, rail = false }: { products: PublicProductCard[]; testId?: string; rail?: boolean }) {
  return (
    <ul className={rail ? "rail gap-4 px-5 lg:grid lg:grid-cols-3 lg:gap-x-6 lg:gap-y-10 lg:px-6" : "grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-6 lg:grid-cols-4 lg:gap-y-12"} data-testid={testId}>
      {products.map((p) => {
        const src = publicImageUrl("product-photos", p.cover_path);
        return (
          <li key={p.slug} className={rail ? "w-[64vw] max-w-[280px] lg:w-auto lg:max-w-none" : "min-w-0"}>
            <Link href={`/products/${p.slug}`} className="card block" data-testid="product-card" data-title={p.title}>
              <span className="relative block aspect-square overflow-hidden rounded-[20px] bg-muted">
                <Cover src={src} alt={`${p.title} 대표 사진`} service={p.category_slug} sizes="(min-width: 1024px) 280px, 50vw" />
                <span className="absolute top-2.5 left-2.5 rounded-full bg-white px-2.5 py-0.5 text-[14px] font-semibold!">{p.category_name}</span>
              </span>
              <span className="mt-2.5 block">
                <span className="line-clamp-2 text-[16px] leading-[1.4] font-semibold! tracking-[-0.02em] break-keep">{p.title}</span>
                <span className="mt-0.5 block truncate text-[14px] text-muted-foreground">{p.provider_name}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2.5">
                  <span className="text-[16px] font-semibold! text-[var(--brand)] tabular-nums" data-testid="product-card-price">{price(p)}</span>
                  {p.rating_avg != null && <span className="flex items-center gap-1 text-[14px]"><Star aria-hidden className="size-4 fill-[#f0a92e] text-[#f0a92e]" />{p.rating_avg} <span className="text-muted-foreground">({p.review_count})</span></span>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** 검색 결과: 사진을 밀착 인화지처럼 붙여 놓고 글은 짧게 (D-071) */
export function ProductSheet({ products, trip = {}, testId }: { products: PublicProductCard[]; /** 고른 날짜와 지역을 상세까지 들고 간다 */ trip?: Trip; testId?: string }) {
  return (
    <ul className="mates mates-sheet" data-testid={testId}>
      {products.map((p) => (
        <li key={p.slug} className="relative" data-bare={p.cover_path ? undefined : true}>
          <Link href={withTrip(`/products/${p.slug}`, trip)} className="card" data-testid="product-card" data-title={p.title}>
            <span className="mate-photo-box"><Cover src={publicImageUrl("product-photos", p.cover_path)} alt={p.cover_path ? `${p.title} 사진` : ""} service={p.category_slug} sizes="(min-width: 1024px) 280px, 50vw" /></span>
            <span className="mate-text">
              <span className="mate-name">{p.title}</span>
              <span className="mate-sub">{p.category_name}, {p.provider_name}</span>
              {p.rating_avg != null && <span className="mate-sub flex items-center gap-1"><Star aria-hidden className="size-4 fill-[#f0a92e] text-[#f0a92e]" />{p.rating_avg} (후기 {p.review_count}개)</span>}
              <span className="mate-price">{price(p)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
