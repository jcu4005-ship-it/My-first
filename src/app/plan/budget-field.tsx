"use client";

import { useRef } from "react";

const QUICK = [100, 200, 300, 500, 1000];

/** 예산(만원): 직접 적거나 눌러서 채운다 */
export function BudgetField({ defaultValue }: { defaultValue: number | "" }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <label htmlFor="plan-budget" className="text-[15px] font-bold">예산 <span className="font-normal text-muted-foreground">(만원, 선택)</span></label>
      <input ref={ref} id="plan-budget" type="text" inputMode="numeric" name="budget" maxLength={7} placeholder="예: 200" defaultValue={defaultValue} className="mt-2 h-13 w-full border text-[20px] font-semibold" />
      <div className="mt-1 flex flex-wrap gap-x-4">
        {QUICK.map((v) => (
          <button key={v} type="button" onClick={() => { if (ref.current) ref.current.value = String(v); }} className="min-h-11 text-[15px] font-semibold underline-offset-4 hover:underline">{v.toLocaleString("ko-KR")}만원</button>
        ))}
      </div>
    </div>
  );
}
