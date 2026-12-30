import Image from "next/image";
import Link from "next/link";

import { categoryImage } from "@/config/mood";

/** 둥근 사진 직군: 기본은 휴대폰에서 옆으로 넘기는 줄, grid 는 한 화면에 모두 보이는 세 칸 */
export function CategoryRail({ items, testId, grid = false }: { grid?: boolean; items: { slug: string; name: string; image?: string | null; href: string; active?: boolean; testId?: string }[]; testId?: string }) {
  return (
    <ul className={grid ? "mt-6 grid grid-cols-3 gap-x-3 gap-y-6 lg:grid-cols-6 lg:gap-y-9" : "rail gap-3.5 px-5 pb-1 lg:grid lg:grid-cols-6 lg:gap-x-4 lg:gap-y-7 lg:px-6"} data-testid={testId}>
      {items.map((c) => (
        <li key={c.slug} className={grid ? "min-w-0" : "w-[76px] lg:w-auto"}>
          <Link href={c.href} data-testid={c.testId} aria-current={c.active ? "page" : undefined} className="group block text-center">
            <span className={`relative mx-auto block overflow-hidden bg-[#ecdfd9] ${grid ? "size-[92px] rounded-[30px] lg:size-[124px] lg:rounded-[40px]" : "size-[76px] rounded-[26px] lg:size-[104px] lg:rounded-[34px]"} ${c.active ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`}>
              <Image src={categoryImage(c.slug, c.image)} unoptimized={Boolean(c.image)} alt="" fill sizes="124px" className="object-cover" />
            </span>
            <span className={`mt-2 block leading-[1.3] break-keep ${grid ? "text-[15px] lg:text-[16px]" : "text-[13px] lg:text-[15px]"} ${c.active ? "font-semibold" : "font-medium"}`}>{c.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
