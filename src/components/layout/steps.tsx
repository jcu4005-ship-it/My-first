import { Check } from "lucide-react";

/** 예약 3단계 표시 (now: 1 날짜, 2 정보, 3 결제) */
export function Steps({ now, labels }: { now: number; labels: string[] }) {
  return (
    <ol className="flex" aria-label="예약 단계">
      {labels.map((l, i) => (
        <li key={l} aria-current={now === i + 1 ? "step" : undefined} className="relative flex-1 text-center text-[13px]">
          {i > 0 && <span aria-hidden className="absolute top-[13px] right-[calc(50%+18px)] left-[calc(-50%+18px)] h-px bg-[#d8c6bc]" />}
          <span aria-hidden className={`mx-auto flex size-7 items-center justify-center rounded-full text-[12px] ${i < now ? "bg-foreground text-background" : "bg-[#ecdfd9] text-[#5a4d47]"}`}>{i + 1 < now ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}</span>
          <span className={`mt-1.5 block ${i < now ? "font-semibold" : "text-muted-foreground"}`}>{l}</span>
        </li>
      ))}
    </ol>
  );
}
