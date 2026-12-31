import { HALL_ITEMS, hallTermText, type HallTerm } from "@/lib/products/hall-terms";

/** 웨딩홀 항목별 조건표 */
export function HallTerms({ terms }: { terms: HallTerm[] }) {
  return (
    <dl className="mt-3 border-b border-border text-[16px]" data-testid="hall-terms">
      {HALL_ITEMS.map(([item, name]) => {
        const t = terms.find((x) => x.item === item);
        return (
          <div key={item} className="flex items-baseline justify-between gap-4 border-t border-border py-3" data-item={item}>
            <dt className="shrink-0 font-semibold">{name}</dt>
            <dd className={t ? "text-right break-keep" : "text-right text-muted-foreground"}>{hallTermText(t)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
