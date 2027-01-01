import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { HALL_SERVICE } from "@/config/wedding";
import { formatPrice } from "@/lib/format";
import { MEAL_TYPES } from "@/lib/products/hall-info";
import { HALL_ITEMS, type HallTerm } from "@/lib/products/hall-terms";

const GROUPS = [["included", "포함되어 있습니다"], ["partner_only", "지정 업체만 가능합니다"], ["extra", "추가 비용이 있습니다"], ["outside_ok", "따로 준비하세요"]] as const;

/** 웨딩홀 항목별 조건을 묶음으로 보여 준다. 빈 묶음은 숨기고, 적지 않은 항목은 맨 아래 한 줄로 모은다 */
export function HallTerms({ terms, mealType, event = "wedding" }: { terms: HallTerm[]; mealType?: string; event?: string }) {
  const unknown = HALL_ITEMS.filter(([item]) => !terms.some((t) => t.item === item)).map(([, name]) => name);
  return (
    <div data-testid="hall-terms">
      {GROUPS.map(([policy, title]) => {
        const rows = HALL_ITEMS.flatMap(([item, name]) => terms.filter((t) => t.item === item && t.policy === policy).map((t) => ({ item, name, price: t.extra_price })));
        if (rows.length === 0) return null;
        return (
          <section key={policy} className="pt-8" data-policy={policy}>
            <h2 className="mb-1.5">{title}</h2>
            <ul>
              {rows.map((r) => {
                const service = policy === "outside_ok" ? HALL_SERVICE[r.item] : undefined;
                const side = policy === "extra" ? formatPrice(r.price ?? 0) : r.price ? `추가 비용 ${formatPrice(r.price)}` : r.item === "meal" ? (MEAL_TYPES.find(([k]) => k === mealType)?.[1] ?? "") : "";
                const text = <><span className={service ? "font-medium!" : ""}>{service ? `${r.name} 찾기` : r.name}</span><span className="ml-auto text-right break-keep text-muted-foreground">{side}</span></>;
                return (
                  <li key={r.item} data-item={r.item} className="border-b border-border">
                    {service
                      ? <Link href={`/providers?event=${event}&category=${service}`} className="flex min-h-14 items-center gap-3 active:bg-[#f6e6ea]">{text}<ChevronRight aria-hidden className="size-5 shrink-0" strokeWidth={1.6} /></Link>
                      : <span className="flex gap-4 py-3.5 leading-[1.55]">{text}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {unknown.length > 0 && <p className="pt-5 text-[14px] leading-[1.55] break-keep text-muted-foreground" data-testid="hall-unknown">예식장에 확인할 항목: {unknown.join(", ")}</p>}
    </div>
  );
}
