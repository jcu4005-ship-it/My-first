import Link from "next/link";

import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";
import { formatPrice } from "@/lib/format";
import type { PublicProviderCard } from "@/lib/products/public-queries";

/** 전문가 카드: 대표 사진 · 이름 · 한 줄 소개 · 분야·지역 · 후기 · 시작가. 사진이 없으면 사진 같은 장면(빛망울) */
export function ProviderCard({ provider }: { provider: PublicProviderCard }) {
  return (
    <Link href={`/providers/${provider.slug}`} className="group flex h-full flex-col" data-testid="provider-card" data-name={provider.name}>
      <span className="lift-sm relative block aspect-[4/5] overflow-hidden rounded-md bg-muted">
        <Photo src={provider.cover} alt={`${provider.name} 대표 사진`} sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw" className="transition-transform duration-500 group-hover:scale-[1.03]"
          fallback={<><Scene seed={provider.slug} /><span aria-hidden className="absolute inset-x-0 bottom-0 z-10 p-4 font-display text-xl leading-tight font-medium break-keep text-white [text-shadow:0_2px_14px_rgba(0,0,0,.5)]">{provider.name}</span></>} />
      </span>
      <span className="mt-3 flex min-w-0 flex-col gap-1">
        <span className="font-display text-[18px] font-medium tracking-[-0.02em] group-hover:underline group-hover:underline-offset-4">{provider.name}</span>
        <span className="text-xs text-muted-foreground">{provider.category_name}{provider.regions.length > 0 ? ` · ${provider.regions.slice(0, 2).join(", ")}` : ""}</span>
        {provider.headline && <span className="line-clamp-2 text-sm text-muted-foreground">{provider.headline}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
          {provider.avg != null ? <span>★ {provider.avg} <span className="text-muted-foreground">({provider.review_count})</span></span> : <span className="text-xs text-muted-foreground">사업자 확인</span>}
          {provider.starting_price != null && <span className="font-bold">{formatPrice(provider.starting_price)}<span className="ml-0.5 text-xs font-normal text-muted-foreground">부터</span></span>}
        </span>
      </span>
    </Link>
  );
}
