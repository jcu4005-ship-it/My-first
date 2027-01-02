import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

/** 진행 단계 표시 (예약: 날짜, 정보, 결제 / 입점 지원). 지난 단계와 지금 단계는 굵은 선 */
export function Steps({ now, labels }: { now: number; labels: string[] }) {
  return (
    <ol className="flex gap-2" aria-label="진행 단계">
      {labels.map((l, i) => (
        <li key={l} aria-current={now === i + 1 ? "step" : undefined} className={cn("flex flex-1 items-center gap-1.5 border-t-4 pt-2 text-[14px]", i < now ? "border-[var(--brand)] text-[var(--brand)]" : "border-border text-muted-foreground", now === i + 1 && "w5")}>
          {i + 1 < now ? <Check aria-hidden className="size-3.5" strokeWidth={2} /> : <span aria-hidden className="tabular-nums">{i + 1}</span>}{l}
        </li>
      ))}
    </ol>
  );
}
