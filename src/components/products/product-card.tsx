import Link from "next/link";

import { Cover } from "@/components/media/cover";
import { formatPrice } from "@/lib/format";
import type { PublicProductCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";
import { cn } from "@/lib/utils";

const price = (p: PublicProductCard) => (p.starting_price != null ? `${formatPrice(p.starting_price)}${p.price_type === "consult" ? " 상담" : "부터"}` : "");
const RATIO = ["aspect-[4/5]", "aspect-[5/4]", "aspect-square"];

/** 상품 지면: 사진이 왼쪽·오른쪽으로 번갈아 놓이고 제목과 가격이 옆에서 받친다 */
export function ProductSpread({ products, testId }: { products: PublicProductCard[]; testId?: string }) {
  return (
    <ul className="grid gap-y-12 lg:grid-cols-2 lg:gap-x-16 lg:gap-y-20" data-testid={testId}>
      {products.map((p, i) => {
        const flip = i % 2 === 1;
        return (
          <li key={p.slug} className={cn("min-w-0", flip && "lg:mt-24")}>
            <Link href={`/products/${p.slug}`} className="group flex items-end gap-4 sm:gap-6" data-testid="product-card" data-title={p.title}>
              <span className={cn("relative block w-[58%] shrink-0 overflow-hidden bg-[#dfe3e8]", RATIO[i % 3], flip ? "order-2 -mr-4 sm:mr-0" : "-ml-4 sm:ml-0")}>
                <Cover src={publicImageUrl("product-photos", p.cover_path)} alt={`${p.title} 대표 사진`} word={p.category_name} seed={p.slug} sizes="(min-width: 1024px) 330px, 58vw" />
              </span>
              <span className={cn("block min-w-0 flex-1 pb-1", flip && "order-1")}>
                <span className="block text-[13px] text-muted-foreground">{p.provider_name}</span>
                <span className="mt-1.5 block text-[20px] leading-[1.28] font-bold tracking-[-0.035em] break-keep group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4 sm:text-[26px]">{p.title}</span>
                <span className="mt-3 block text-[15px] font-semibold" data-testid="product-card-price">{price(p)}</span>
                {p.rating_avg != null && <span className="block text-[13px] text-muted-foreground">★ {p.rating_avg} ({p.review_count})</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** 순서지: 사진 없이 이름과 가격만 크게. 빠르게 훑어 고르는 목록 */
export function ProductProgram({ products }: { products: PublicProductCard[] }) {
  return (
    <ul className="grid gap-y-6 lg:grid-cols-2 lg:gap-x-16 lg:gap-y-8">
      {products.map((p) => (
        <li key={p.slug}>
          <Link href={`/products/${p.slug}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-5" data-title={p.title}>
            <span className="text-[19px] leading-[1.35] font-bold tracking-[-0.03em] break-keep group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4 sm:text-[22px]">{p.title}</span>
            <span className="text-[17px] font-semibold tabular-nums">{p.starting_price != null ? formatPrice(p.starting_price) : "상담"}</span>
            <span className="mt-0.5 text-[14px] text-muted-foreground">{p.provider_name}, {p.category_name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
