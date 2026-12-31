import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { HeartButton } from "@/components/products/heart-button";
import { formatPrice } from "@/lib/format";
import type { MateCard } from "@/lib/products/mates";

const priceText = (m: MateCard) => (m.price == null ? null : m.consult ? `유료 상담 ${formatPrice(m.price)}` : m.price === 0 ? formatPrice(0) : `${formatPrice(m.price)}부터`);

/** 메이트 목록: 화면 폭을 꽉 채운 사진 + 이름 + 지역·상품 + 가격. 카드 전체가 눌린다 */
export function MateCards({ mates, region, saved, loginHref }: { mates: MateCard[]; region?: string; /** 내가 저장한 상품 */ saved: Set<string>; /** 로그인 전이면 하트가 보낼 곳 */ loginHref?: string }) {
  return (
    <ul className="sm:grid sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-3" data-testid="providers-list">
      {mates.map((m, i) => (
        <li key={m.slug} className="relative">
          <Link href={`/providers/${m.slug}`} className="card mb-7 block leading-[1.55]!" data-testid="provider-card" data-name={m.name}>
            <span className="relative -mx-5 mb-3.5 block h-[200px] overflow-hidden bg-muted sm:mx-0"><Cover src={m.cover} alt={`${m.name} 대표 사진`} word={m.name} seed={m.slug} sizes="(min-width: 1024px) 370px, (min-width: 640px) 50vw, 100vw" priority={i < 2} /></span>
            <span className="flex items-center justify-between gap-2"><span className="truncate text-[19px] leading-[1.55]! font-semibold!">{m.name}</span><ChevronRight aria-hidden className="size-5 shrink-0" strokeWidth={1.6} /></span>
            <span className="block truncate text-[16px] leading-[1.55]! text-muted-foreground">{[m.place ?? region ?? m.regions.slice(0, 2).join("·"), m.title].filter(Boolean).join(", ")}</span>
            {priceText(m) && <span className="mt-1 block text-[16px] leading-[1.55]! font-semibold!">{priceText(m)}</span>}
          </Link>
          {m.product && <HeartButton key={`${m.product}|${saved.has(m.product)}`} product={m.product} name={m.name} saved={saved.has(m.product)} loginHref={loginHref} />}
        </li>
      ))}
    </ul>
  );
}
