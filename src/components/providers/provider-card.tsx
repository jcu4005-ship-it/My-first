import Link from "next/link";

import { Cover } from "@/components/media/cover";
import { formatPrice } from "@/lib/format";
import type { PublicProviderCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";
import { cn } from "@/lib/utils";

/** 휴대폰은 5명, PC는 6명 단위로 크기·비율·높이가 엇갈린다 */
const M = [
  { li: "col-span-12 -mx-4 sm:mx-0", img: "aspect-[4/5]" },
  { li: "col-span-7", img: "aspect-[3/4]" },
  { li: "col-span-5 mt-20", img: "aspect-square" },
  { li: "col-span-5 self-end", img: "aspect-[4/5]" },
  { li: "col-span-7", img: "aspect-[5/4]" },
];
const D = [
  { li: "lg:col-span-5 lg:mt-0 lg:self-start", img: "lg:aspect-[4/5]" },
  { li: "lg:col-span-4 lg:mt-0 lg:self-end", img: "lg:aspect-square" },
  { li: "lg:col-span-3 lg:mt-16 lg:self-start", img: "lg:aspect-[3/4]" },
  { li: "lg:col-span-3 lg:mt-0 lg:self-end", img: "lg:aspect-[3/4]" },
  { li: "lg:col-span-5 lg:mt-0 lg:self-start", img: "lg:aspect-[5/4]" },
  { li: "lg:col-span-4 lg:mt-24 lg:self-start", img: "lg:aspect-[4/5]" },
];

/** 전문가 지면: 이름이 제목이고 사진이 표지다. 상자·테두리 없이 크기 차이로 위계를 만든다 */
export function ProviderMosaic({ providers, testId }: { providers: PublicProviderCard[]; testId?: string }) {
  return (
    <ul className="grid grid-cols-12 gap-x-3 gap-y-10 sm:gap-x-6 lg:gap-y-16" data-testid={testId}>
      {providers.map((p, i) => {
        const [m, d] = [M[i % M.length], D[i % D.length]];
        const lead = i % M.length === 0;
        return (
          <li key={p.slug} className={cn("min-w-0", m.li, d.li)}>
            <Link href={`/providers/${p.slug}`} className="group block" data-testid="provider-card" data-name={p.name}>
              <span className={cn("relative block overflow-hidden bg-[#dfe3e8]", m.img, d.img)}>
                <Cover src={publicImageUrl("product-photos", p.cover_path) ?? p.cover} alt={`${p.name} 대표 사진`} word={p.name} seed={p.slug} sizes={lead ? "(min-width: 1024px) 480px, 100vw" : "(min-width: 1024px) 400px, 60vw"} />
              </span>
              <span className={cn("mt-3 block", lead && "px-4 sm:px-0")}>
                <span className={cn("block font-extrabold tracking-[-0.04em] break-keep group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4", lead ? "text-[32px] leading-[1.1]" : "text-[20px] leading-[1.2] lg:text-[24px]")}>{p.name}</span>
                {p.headline && <span className={cn("mt-1.5 block font-serif-kr leading-[1.6] break-keep", lead ? "text-[17px]" : "line-clamp-2 text-[14px]")}>{p.headline}</span>}
                <span className="mt-1.5 block text-[13px] leading-[1.5] text-muted-foreground">{p.category_name}{p.regions.length > 0 ? `, ${p.regions.slice(0, 2).join("·")}` : ""}{p.avg != null ? ` ★ ${p.avg} (${p.review_count})` : ""}</span>
                {p.starting_price != null && <span className="block text-[15px] font-semibold">{formatPrice(p.starting_price)}부터</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
