import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Photo } from "@/components/media/photo";
import { Thumb } from "@/components/media/thumb";
import { HeartButton } from "@/components/products/heart-button";
import { formatPrice } from "@/lib/format";
import type { MateCard } from "@/lib/products/mates";
import { cn } from "@/lib/utils";

const priceText = (m: MateCard) => m.hall?.price ?? (m.price == null ? null : m.consult ? `유료 상담 ${formatPrice(m.price)}` : m.price === 0 ? formatPrice(0) : `${formatPrice(m.price)}부터`);

/** 메이트 목록: 화면 폭을 꽉 채운 사진 + 이름 + 지역·상품 + 가격. 사진이 없으면 직군 그림을 작게. 카드 전체가 눌리고, 웨딩홀은 상세로 바로 간다 */
export function MateCards({ mates, region, saved, loginHref }: { mates: MateCard[]; region?: string; /** 내가 저장한 상품 */ saved: Set<string>; /** 로그인 전이면 하트가 보낼 곳 */ loginHref?: string }) {
  return (
    <ul className="sm:grid sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-3" data-testid="providers-list">
      {mates.map((m, i) => {
        const bare = !m.cover;
        return (
          <li key={m.slug} className="relative">
            <Link href={m.hall && m.product ? `/products/${m.product}` : `/providers/${m.slug}`} className={cn("card block leading-[1.55]!", bare ? "mb-4 flex items-center gap-4 border-t border-border pt-4" : "mb-[26px]")} data-testid="provider-card" data-name={m.name}>
              {m.cover && <span className="relative -mx-5 mb-3.5 block h-[216px] overflow-hidden bg-muted sm:mx-0"><Photo src={m.cover} alt={`${m.name} 대표 사진`} sizes="(min-width: 1024px) 370px, (min-width: 640px) 50vw, 100vw" priority={i < 2} fallback={null} /></span>}
              {bare && <Thumb service={m.service} size={96} />}
              <span className="block min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2"><span className="truncate text-[19px] leading-[1.55]! font-semibold!">{m.name}</span><ChevronRight aria-hidden className="size-5 shrink-0" strokeWidth={1.6} /></span>
              <span className={cn("block truncate text-[16px] leading-[1.55]! text-muted-foreground", bare && "pr-12")}>{m.hall?.line || [region ?? m.regions.slice(0, 2).join("·"), m.title].filter(Boolean).join(", ")}</span>
              {priceText(m) && <span className={cn("mt-1 block text-[16px] leading-[1.55]! font-semibold!", bare && "pr-12")}>{priceText(m)}</span>}
              </span>
            </Link>
            {m.product && <HeartButton key={`${m.product}|${saved.has(m.product)}`} product={m.product} name={m.name} saved={saved.has(m.product)} loginHref={loginHref} plain={bare} className={bare ? "absolute top-[54px] -right-2.5" : "absolute top-2 -right-3 sm:right-2"} />}
          </li>
        );
      })}
    </ul>
  );
}
