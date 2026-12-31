import Image from "next/image";
import Link from "next/link";

import { PickRow } from "@/components/ui/pick-row";
import { Sheet } from "@/components/ui/sheet";

export type ServiceTile = { slug: string; name: string; href: string; photo: { src: string; at?: string } | null };

/** 행사 홈의 사진 직군 4열. 다 보이지 않으면 마지막 칸 "전체 보기"가 묶음별 목록을 연다. 사진과 이름 전체가 눌리고, 사진이 없는 직군은 연한 바탕에 이름만 둔다 */
export function ServiceGrid({ services, rest, groups }: { services: ServiceTile[]; rest: number; groups: { title: string; items: { slug: string; name: string; href: string }[] }[] }) {
  return (
    <ul className="tiles" data-testid="home-categories">
      {services.map((s, i) => (
        <li key={s.slug}>
          <Link href={s.href} className="tile" data-testid="event-service" data-slug={s.slug}>
            {s.photo
              ? <><span className="tile-box"><Image src={s.photo.src} alt="" fill sizes="(min-width: 1024px) 180px, 25vw" priority={i < 9} unoptimized={/^https?:/.test(s.photo.src)} className="object-cover" style={{ objectPosition: s.photo.at }} /></span>{s.name}</>
              : <span className="tile-box tile-name">{s.name}</span>}
          </Link>
        </li>
      ))}
      {rest > 0 && (
        <li>
          <Sheet label="전체 보기" title="전체 직군" testId="services-all" trigger={<><span className="tile-box tile-all">+{rest}</span>전체 보기</>}>
            {groups.map((g) => (
              <section key={g.title} className="pt-3 pb-4" aria-label={g.title}>
                <h3 className="text-[14px]! font-semibold! text-[#5a5752]">{g.title}</h3>
                <ul>{g.items.map((s) => <li key={s.slug}><PickRow href={s.href} on={false} testId="service-row">{s.name}</PickRow></li>)}</ul>
              </section>
            ))}
          </Sheet>
        </li>
      )}
    </ul>
  );
}
