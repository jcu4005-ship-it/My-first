import { hallInfoRows, type HallInfo } from "@/lib/products/hall-info";

/** 웨딩홀 핵심 정보: 두 칸씩 나란히 */
export function HallInfoGrid({ info }: { info: HallInfo | null | undefined }) {
  return (
    <>
      <dl className="mt-3 grid grid-cols-2 border-t border-l border-border" data-testid="hall-info">
        {hallInfoRows(info).map((r) => (
          <div key={r.label} className="border-r border-b border-border px-3.5 py-3" data-item={r.label}>
            <dt className="text-[14px] text-muted-foreground">{r.label}</dt>
            <dd className={r.known ? "mt-0.5 text-[16px] font-semibold break-keep" : "mt-0.5 text-[15px] break-keep text-muted-foreground"}>{r.text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[14px] leading-[1.6] text-muted-foreground">식대와 대관료는 예약 금액에 자동으로 더해지지 않아요. 실제 총액은 인원과 메뉴에 따라 달라져요.</p>
    </>
  );
}
