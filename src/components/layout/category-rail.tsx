import Image from "next/image";
import Link from "next/link";

import { categoryImage } from "@/config/mood";

/** 둥근 사진 분야 줄: 휴대폰은 옆으로 넘기고 PC는 한눈에 */
export function CategoryRail({ items, testId }: { items: { slug: string; name: string; image?: string | null; href: string; active?: boolean; testId?: string }[]; testId?: string }) {
  return (
    <ul className="rail gap-3.5 px-5 pb-1 lg:grid lg:grid-cols-6 lg:gap-x-4 lg:gap-y-7 lg:px-6" data-testid={testId}>
      {items.map((c) => (
        <li key={c.slug} className="w-[76px] lg:w-auto">
          <Link href={c.href} data-testid={c.testId} aria-current={c.active ? "page" : undefined} className="group block text-center">
            <span className={`relative mx-auto block size-[76px] overflow-hidden rounded-[26px] bg-[#ecdfd9] lg:size-[104px] lg:rounded-[34px] ${c.active ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`}>
              <Image src={categoryImage(c.slug, c.image)} unoptimized={Boolean(c.image)} alt="" fill sizes="104px" className="object-cover" />
            </span>
            <span className={`mt-2 block text-[13px] leading-[1.3] break-keep lg:text-[15px] ${c.active ? "font-semibold" : "font-medium"}`}>{c.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
