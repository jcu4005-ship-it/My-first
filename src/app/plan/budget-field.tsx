"use client";

import { useRef } from "react";

const QUICK = [100, 200, 300, 500, 1000];

/** 예산(만원): 직접 적거나 눌러서 채운다 */
export function BudgetField({ defaultValue }: { defaultValue: number | "" }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <label htmlFor="plan-budget" className="text-[15px] font-semibold">예산 <span className="font-normal text-muted-foreground">(만원, 선택)</span></label>
      <input ref={ref} id="plan-budget" type="text" inputMode="numeric" name="budget" maxLength={7} placeholder="예: 200" defaultValue={defaultValue} className="mt-2 h-12 w-full border px-3 text-[15px]" />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK.map((v) => (
          <button key={v} type="button" onClick={() => { if (ref.current) ref.current.value = String(v); }} className="h-9 rounded-full bg-muted px-3 text-[13px] hover:bg-[#e9d7c5]">{v.toLocaleString("ko-KR")}만원</button>
        ))}
      </div>
    </div>
  );
}
