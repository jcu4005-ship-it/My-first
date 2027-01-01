import Link from "next/link";
import { Check } from "lucide-react";

import { ServiceFace, type ServicePhoto } from "@/components/layout/service-face";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export type ServiceTile = { slug: string; name: string; href: string; photo: ServicePhoto };

/** 행사 홈의 사진 직군 4열. 다 보이지 않으면 마지막 칸 "전체 보기"가 묶음별 목록을 연다. 사진과 이름 전체가 눌리고, 사진이 없는 직군은 그림을 둔다 */
export function ServiceGrid({ services, rest, groups }: { services: ServiceTile[]; rest: number; groups: { title: string; items: ServiceTile[] }[] }) {
  return (
    <ul className="tiles" data-testid="home-categories">
      {services.map((s, i) => (
        <li key={s.slug}>
          <Link href={s.href} className="tile" data-testid="event-service" data-slug={s.slug}>
            <ServiceFace {...s} priority={i < 9} />
          </Link>
        </li>
      ))}
      {rest > 0 && (
        <li>
          <Sheet label="전체 보기" title="전체 직군" testId="services-all" trigger={<><span className="tile-box tile-all">+{rest}</span>전체 보기</>}>
            {groups.map((g) => (
              <section key={g.title} className="pt-3 pb-4" aria-label={g.title}>
                <h3 className="text-[16px]! font-semibold!">{g.title}</h3>
                <ServicePicks items={g.items} testId={() => "service-row"} className="mt-2" />
              </section>
            ))}
          </Sheet>
        </li>
      )}
    </ul>
  );
}

/** 직군 고르기: 글자를 늘어놓지 않고 사진 칸으로. rail 이면 옆으로 넘긴다 */
export function ServicePicks({ items, on, rail, testId, className }: { items: ServiceTile[]; on?: string; rail?: boolean; testId?: (slug: string) => string; className?: string }) {
  return (
    <ul className={cn(rail ? "tile-rail" : "tiles", className)}>
      {items.map((s) => <li key={s.slug}><Link href={s.href} className="tile" aria-current={on === s.slug ? "true" : undefined} data-testid={testId?.(s.slug)}><ServiceFace {...s}>{on === s.slug && <span className="tile-on"><Check aria-hidden className="size-4" strokeWidth={2.5} /></span>}</ServiceFace></Link></li>)}
    </ul>
  );
}
