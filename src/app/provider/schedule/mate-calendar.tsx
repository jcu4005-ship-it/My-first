"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Chevron } from "@/components/mate/icons";
import { MoreMenu } from "@/components/mate/more-menu";
import { addMonths, monthGrid } from "@/lib/products/schedule";

import { setAllProductDaysAction } from "../products/[id]/schedule/actions";

const LEGEND = [["예약 받는 날", "#e3e0db"], ["요청", "#ebc987"], ["확정", "#9cc7b1"]] as const;
const SHOW = 5; // 고른 날짜를 글로 다 적는 최대 개수

type Props = { month: string; today: string; last: string; /** 날짜별로 열린 상품 수 */ open: Record<string, number>; products: number; booked: Record<string, number>; requested: Record<string, number>; capacity: number };

/** 모든 상품의 예약 받는 날을 한 달력에서 바꾼다. 날짜를 고르면 아래에 버튼이 나온다 */
export function MateCalendar({ month, today, last, open, products, booked, requested, capacity }: Props) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(setAllProductDaysAction);
  const [picked, setPicked] = useState<string[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const boxes = () => [...(formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]") ?? [])];
  const sync = useCallback(() => setPicked([...(formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]:checked") ?? [])].map((c) => c.value)), []);
  // 화면이 준비되기 전에 누른 날짜도 놓치지 않고, 저장에 성공하면 고른 표시를 비운다
  useEffect(() => {
    if (state.status === "success") formRef.current?.querySelectorAll<HTMLInputElement>("input[name=days]").forEach((c) => { c.checked = false; });
    sync();
  }, [state, sync]);
  const weeks = monthGrid(month);
  const pickWeekends = () => {
    const days = new Set(weeks.flatMap((w) => [w[0], w[6]]));
    const list = boxes().filter((c) => !c.disabled && days.has(c.value));
    const all = list.every((c) => c.checked);
    list.forEach((c) => { c.checked = !all; });
    sync();
  };
  const [year, m] = month.split("-");
  const names = picked.slice(0, SHOW).map((d) => Number(d.slice(8))).join(", ");
  const nav = "flex size-11 items-center justify-center";

  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} onChange={sync} data-testid="schedule-form">
      <div className="flex h-9 items-center justify-between">
        <h1 className="m-h1">일정</h1>
        <MoreMenu items={[{ label: "이 달 주말 모두 고르기", onSelect: pickWeekends, testId: "schedule-weekends" }, { label: `하루 예약 수 (지금 ${capacity}건)`, href: "/provider/profile#capacity" }]} />
      </div>
      <nav className="mt-[7px] flex items-center justify-between" aria-label="달 이동">
        {month > today.slice(0, 7) ? <Link href={`?month=${addMonths(month, -1)}`} aria-label="이전 달" className={`${nav} -ml-[9px]`}><Chevron to="prev" /></Link> : <span className="size-11" />}
        <h2 className="m-h2 -mt-0.5" data-testid="schedule-month">{year}년 {Number(m)}월</h2>
        {month < addMonths(today.slice(0, 7), 12) ? <Link href={`?month=${addMonths(month, 1)}`} aria-label="다음 달" className={`${nav} -mr-[9px]`}><span className="translate-x-[3px]"><Chevron to="next" /></span></Link> : <span className="size-11" />}
      </nav>
      <table className="mt-1 w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1 text-center" aria-label={`${Number(m)}월 달력`}>
        <thead><tr>{[..."일월화수목금토"].map((w) => <th key={w} scope="col" className="m-note pb-1.5">{w}</th>)}</tr></thead>
        <tbody>
          {weeks.map((week, i) => (
            <tr key={i}>
              {week.map((d, j) => {
                if (!d) return <td key={j} />;
                const ok = booked[d] ?? 0, wait = requested[d] ?? 0, opened = open[d] ?? 0;
                const tone = ok >= capacity || (ok > 0 && !wait) ? "ok" : wait ? "wait" : opened ? "open" : undefined;
                const count = tone === "ok" ? ok : wait;
                const label = tone === "ok" || tone === "wait" ? `${tone === "ok" ? "확정" : "요청"}${count > 1 ? ` ${count}` : ""}` : opened && opened < products ? "일부" : "";
                return (
                  <td key={d} className="p-0">
                    <label className="m-day" data-tone={tone} data-testid="schedule-day" data-day={d}>
                      <input type="checkbox" name="days" value={d} disabled={d < today || d > last} className="sr-only" aria-label={`${Number(d.slice(8))}일 ${label || (opened ? "예약 받는 날" : "받지 않는 날")}`} />
                      <span>{Number(d.slice(8))}</span>
                      {label && <small>{label}</small>}
                    </label>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="m-note mt-3 flex gap-4" aria-label="달력 색 설명">{LEGEND.map(([t, c]) => <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="relative -top-px size-3" style={{ background: c }} />{t}</li>)}</ul>
      {(picked.length > 0 || state.message) && (
        <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-background lg:bottom-0" data-testid="schedule-bar">
          <div className="mx-auto w-full max-w-[640px] px-5 py-3">
            {picked.length > 0 ? <p className="m-body m-strong" aria-live="polite">{Number(m)}월 {names}일{picked.length > SHOW ? ` 외 ${picked.length - SHOW}일` : ""} 선택</p> : null}
            {(picked.length === 0 || state.status === "error") && <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />}
            {picked.length > 0 && (
              <div className="mt-[9px] flex gap-2">
                <button type="submit" name="state" value="open" disabled={pending} className="m-btn flex-1 basis-0" data-testid="schedule-open">예약 받기</button>
                <button type="submit" name="state" value="closed" disabled={pending} className="m-btn m-line flex-1 basis-0" data-testid="schedule-close">받지 않기</button>
              </div>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
