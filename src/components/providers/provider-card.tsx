import Link from "next/link";
import { BadgeCheck, Star } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { Go } from "@/components/ui/go";
import { formatShort } from "@/lib/format";
import type { PublicProviderCard } from "@/lib/products/public-queries";
import { publicImageUrl } from "@/lib/storage/images";

/** 메이트 목록. rail: 옆으로 넘기는 큰 사진 줄, 아니면 두 줄 격자 */
export function ProviderList({ providers, testId, rail = false }: { providers: PublicProviderCard[]; testId?: string; rail?: boolean }) {
  return (
    <ul className={rail ? "rail gap-4 px-5 lg:grid lg:grid-cols-4 lg:gap-6 lg:px-6" : "grid grid-cols-2 gap-x-3.5 gap-y-8 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12"} data-testid={testId}>
      {providers.map((p) => (
        <li key={p.slug} className={rail ? "w-[66vw] max-w-[290px] lg:w-auto lg:max-w-none" : "min-w-0"}>
          <Link href={`/providers/${p.slug}`} className="card block" data-testid="provider-card" data-name={p.name}>
            <span className="relative block aspect-square overflow-hidden cover-box bg-muted">
              <Cover src={publicImageUrl("product-photos", p.cover_path) ?? p.cover} alt={`${p.name} 대표 사진`} service={p.category_slug} sizes="(min-width: 1024px) 270px, 66vw" />
            </span>
            <span className="mt-3 flex items-center gap-1">
              <span className="truncate text-[17px] font-medium! tracking-[-0.03em]">{p.name}</span>
              <BadgeCheck role="img" aria-label="사업자 확인 완료" className="size-[18px] shrink-0 fill-[#2f6fd0] text-white" />
              <Go />
            </span>
            <span className="block truncate text-[14px] text-muted-foreground">{p.category_name}{p.regions.length > 0 ? ` · ${p.regions.slice(0, 2).join("·")}` : ""}</span>
            {p.avg != null && <span className="mt-0.5 flex items-center gap-1 text-[14px]"><Star aria-hidden className="size-3.5 fill-[#f0a92e] text-[#f0a92e]" />{p.avg} <span className="text-muted-foreground">(후기 {p.review_count}개)</span></span>}
            {p.starting_price != null && <span className="price mt-0.5 block text-[16px] font-semibold!">{formatShort(p.starting_price)}부터</span>}
            {p.has_product === false && <span className="mt-0.5 block text-[16px]">상품 준비 중</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
