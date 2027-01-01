"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { DAY_STATE_LABEL, monthGrid } from "@/lib/products/schedule";

import { setProductDaysAction } from "./actions";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 한 달 달력: 날짜를 체크하고 열기·닫기·표시 지우기 중 하나를 누른다. 지난 날짜는 고를 수 없다 */
export function ScheduleForm({ productId, month, today, last, states, booked, capacity }: { productId: string; month: string; today: string; last: string; states: Record<string, "open" | "closed">; booked: Record<string, number>; capacity: number }) {
  const [state, { action, onSubmit }, pending, by] = useDirectFormAction(setProductDaysAction);
  const weeks = monthGrid(month);
  const formRef = useRef<HTMLFormElement>(null);
  // 저장에 성공하면 고른 날짜 표시를 비운다 (다음 변경을 새로 고를 수 있게). 실패하면 그대로 둔다
  const [none, setNone] = useState(true); // 고른 날짜가 없으면 버튼을 누를 수 없다
  const sync = useCallback(() => setNone(!formRef.current?.querySelector("input[name=days]:checked")), []);
  useEffect(() => {
    if (state.status === "success") formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]").forEach((c) => { c.checked = false; });
    sync();
  }, [state, sync]);
  const weekends = weeks.flatMap((w) => [w[0], w[6]]).filter((d): d is string => !!d && d >= today && d <= last);
  const pickWeekends = () => {
    const boxes = [...(formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]") ?? [])].filter((c) => weekends.includes(c.value));
    const all = boxes.every((c) => c.checked);
    boxes.forEach((c) => { c.checked = !all; });
    sync();
  };
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} onChange={sync} data-testid="schedule-form">
      <input type="hidden" name="productId" value={productId} />
      <table className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1 text-center" aria-label={`${month} 달력`}>
        <thead>
          <tr>{WEEKDAYS.map((w) => <th key={w} scope="col" className="m-note pb-1.5">{w}</th>)}</tr>
        </thead>
        <tbody>
          {weeks.map((week, i) => (
            <tr key={i}>
              {week.map((d, j) => {
                if (!d) return <td key={j} />;
                const s = states[d];
                const count = booked[d] ?? 0;
                const label = count >= capacity ? "마감" : count > 0 ? `확정 ${count}` : "";
                return (
                  <td key={d} className="p-0">
                    <label className="day" data-whole data-tone={count > 0 ? "ok" : s === "open" ? "open" : undefined} data-testid="schedule-day" data-day={d} data-state={s ?? "none"} data-booked={count}>
                      <span><input type="checkbox" name="days" value={d} disabled={d < today || d > last} aria-label={`${Number(d.slice(8))}일 ${label || (s ? DAY_STATE_LABEL[s] : "표시 없음")}`} /><span aria-hidden>{Number(d.slice(8))}</span></span>
                      {label && <small>{label}</small>}
                    </label>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="m-note mt-3 flex gap-4" aria-label="달력 색 설명">{([["예약 받는 날", "#decfca"], ["확정·마감", "#9cc7b1"]] as const).map(([t, c]) => <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="size-3" style={{ background: c }} />{t}</li>)}</ul>
      {weekends.length > 0 && <button type="button" onClick={pickWeekends} className="btn m-btn mt-5" data-testid="schedule-weekends">이 달 주말 모두 고르기</button>}
      <div className="mt-6 flex gap-2">
        <SubmitButton pending={pending} by={by} label="예약 받기" busyLabel="저장 중…" name="state" value="open" disabled={none} className="flex-1 basis-0" data-testid="schedule-open" />
        <SubmitButton pending={pending} by={by} label="받지 않기" busyLabel="저장 중…" name="state" value="closed" variant="outline" disabled={none} className="flex-1 basis-0" data-testid="schedule-close" />
      </div>
      <SubmitButton pending={pending} by={by} label="표시 지우기" name="state" value="clear" variant="danger" disabled={none} className="mt-2" data-testid="schedule-clear" />
      {none && <p className="m-note mt-2">달력에서 날짜를 먼저 골라 주세요.</p>}
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
