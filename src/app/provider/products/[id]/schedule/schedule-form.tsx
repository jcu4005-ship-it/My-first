"use client";

import { useEffect, useRef } from "react";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { DAY_STATE_LABEL, monthGrid } from "@/lib/products/schedule";

import { setAllProductDaysAction, setProductDaysAction } from "./actions";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 한 달 달력: 날짜를 체크하고 열기·닫기·표시 지우기 중 하나를 누른다. 지난 날짜는 고를 수 없다 */
export function ScheduleForm({ productId, month, today, last, states, booked, capacity, partial = [], requested = {} }: { /** 없으면 내 모든 상품을 한 번에 바꾼다 */ productId?: string; /** 일부 상품만 열린 날 */ partial?: string[]; /** 답변을 기다리는 요청 수 */ requested?: Record<string, number>; month: string; today: string; last: string; states: Record<string, "open" | "closed">; booked: Record<string, number>; capacity: number }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(productId ? setProductDaysAction : setAllProductDaysAction);
  const weeks = monthGrid(month);
  const formRef = useRef<HTMLFormElement>(null);
  // 저장에 성공하면 고른 날짜 표시를 비운다 (다음 변경을 새로 고를 수 있게). 실패하면 그대로 둔다
  useEffect(() => {
    if (state.status !== "success") return;
    formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]").forEach((c) => { c.checked = false; });
  }, [state]);
  const weekends = weeks.flatMap((w) => [w[0], w[6]]).filter((d): d is string => !!d && d >= today && d <= last);
  const pickWeekends = () => {
    const boxes = [...(formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]") ?? [])].filter((c) => weekends.includes(c.value));
    const all = boxes.every((c) => c.checked);
    boxes.forEach((c) => { c.checked = !all; });
  };
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} data-testid="schedule-form">
      {productId && <input type="hidden" name="productId" value={productId} />}
      {weekends.length > 0 && <button type="button" onClick={pickWeekends} className="mb-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4" data-testid="schedule-weekends">이 달 주말 모두 고르기</button>}
      <table className="w-full table-fixed border-collapse text-center text-sm" aria-label={`${month} 달력`}>
        <thead>
          <tr>{WEEKDAYS.map((w) => <th key={w} scope="col" className="pb-2 text-xs font-normal text-muted-foreground">{w}</th>)}</tr>
        </thead>
        <tbody>
          {weeks.map((week, i) => (
            <tr key={i}>
              {week.map((d, j) => {
                if (!d) return <td key={j} />;
                const disabled = d < today || d > last;
                const s = states[d];
                const count = booked[d] ?? 0;
                const label = count >= capacity ? "마감" : count > 0 ? `확정 ${count}` : requested[d] ? `요청 ${requested[d]}` : partial.includes(d) ? "일부" : s ? DAY_STATE_LABEL[s] : "";
                return (
                  <td key={d} className="p-0.5">
                    <label
                      className={`flex h-14 flex-col items-center justify-center border text-[13px] has-[:checked]:border-[3px] has-[:checked]:border-foreground has-[:checked]:[font-weight:500] ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"} ${s === "open" && count < capacity ? "border-foreground" : "border-border"}`}
                      data-testid="schedule-day"
                      data-day={d}
                      data-state={s ?? "none"}
                      data-booked={count}
                    >
                      <input type="checkbox" name="days" value={d} disabled={disabled} className="sr-only" aria-label={`${Number(d.slice(8))}일${label ? ` ${label}` : ""}`} />
                      <span>{Number(d.slice(8))}</span>
                      <span className="text-[11px] text-muted-foreground">{label || "\u00a0"}</span>
                    </label>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" name="state" value="open" disabled={pending} data-testid="schedule-open">선택한 날 열기</Button>
        <Button type="submit" name="state" value="closed" variant="outline" disabled={pending} data-testid="schedule-close">선택한 날 닫기</Button>
        <Button type="submit" name="state" value="clear" variant="ghost" disabled={pending} data-testid="schedule-clear">표시 지우기</Button>
      </div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
