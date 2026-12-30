"use client";

import Link from "next/link";
import { useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Steps } from "@/components/layout/steps";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { groupByMonth } from "@/lib/products/schedule";

import { requestReservationAction } from "./actions";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const label = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;

/** 예약 요청 폼: 열린 날짜 중 하나 + 옵션 + 요청 내용. 금액은 안내용이고 실제 금액은 DB가 계산한다 */
export function ReservationForm({ slug, days, options, basePrice, payNow }: { slug: string; days: string[]; basePrice: number; payNow: boolean; options: { name: string; extra_price: number }[] }) {
  const [day, setDay] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const total = basePrice + options.filter((o) => picked.includes(o.name)).reduce((n, o) => n + o.extra_price, 0);
  const [state, { action, onSubmit }, pending] = useDirectFormAction(requestReservationAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="reservation-form" className="mt-4 flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <Steps now={day ? 2 : 1} labels={payNow ? ["날짜", "정보", "결제"] : ["날짜", "정보", "신청"]} />
      <fieldset>
        <legend className="text-sm font-semibold">날짜를 골라 주세요</legend>
        {groupByMonth(days.slice(0, 60)).map((g) => {
          const [y, m] = [Number(g.month.slice(0, 4)), Number(g.month.slice(5))];
          const open = new Set(g.days);
          return (
            <div key={g.month} className="mt-5">
              <p className="text-center text-[17px] font-semibold">{y}년 {m}월</p>
              <div aria-hidden className="mt-3 grid grid-cols-7 text-center text-[13px] text-muted-foreground">{WEEKDAY.map((w) => <span key={w}>{w}</span>)}</div>
              <div className="mt-1 grid grid-cols-7">
                {Array.from({ length: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
                  const d = `${g.month}-${String(i + 1).padStart(2, "0")}`;
                  return open.has(d) ? (
                    <label key={d} className="flex aspect-square cursor-pointer items-center justify-center border-2 border-transparent text-[16px] tabular-nums transition-colors duration-500 hover:border-border has-[:checked]:border-foreground has-[:checked]:[font-weight:500] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground" data-testid="reservation-day" data-day={d}>
                      <input type="radio" name="day" value={d} required aria-label={label(d)} className="sr-only" onChange={() => setDay(d)} />
                      <span aria-hidden>{i + 1}</span>
                    </label>
                  ) : <span key={d} aria-hidden className="flex aspect-square items-center justify-center text-[15px] text-[#a9a198] tabular-nums">{i + 1}</span>;
                })}
              </div>
            </div>
          );
        })}
      </fieldset>
      {options.length > 0 && (
        <fieldset>
          <legend className="text-sm font-semibold">옵션 (선택)</legend>
          <div className="mt-2 flex flex-col gap-2">
            {options.map((o) => (
              <label key={o.name} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="options" value={o.name} className="size-4" onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, o.name] : prev.filter((x) => x !== o.name)))} />
                <span>{o.name}</span>
                <span className="text-muted-foreground">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <label htmlFor="reservation-note" className="text-sm font-semibold">메이트에게 전할 내용 (선택)</label>
        <textarea id="reservation-note" name="note" rows={4} maxLength={1000} placeholder="행사 장소, 인원, 원하는 분위기 등을 적어 주세요" className="mt-2 w-full py-3 text-sm" />
      </div>
      {day && <p className="text-[15px]"><span className="block text-[13px] text-muted-foreground">선택한 날짜</span><strong className="font-semibold">{label(day)}</strong></p>}
      <div className="flex items-end justify-between pt-2"><span className="text-sm">{picked.length > 0 ? `옵션 ${picked.length}개 포함` : "합계"}</span><strong className="serif text-[28px] leading-none tabular-nums" data-testid="reservation-total" aria-live="polite">{formatPrice(total)}</strong></div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {payNow ? "다음 화면에서 금액을 확인하고 결제하면 예약이 확정돼요." : "지금은 결제 없이 예약을 신청해요. 메이트가 수락하면 확정되고, 최종 금액은 메이트와 확인해요."} <a href="#cancellation" className="underline underline-offset-4">취소·변경 정책</a>을 확인해 주세요. 연락처는 보내지 않아요.
      </p>
      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" disabled={pending} className="final w5 w-full" data-testid="reservation-submit">{pending ? "처리 중…" : payNow ? "예약하고 결제하기" : "예약 신청하기"}</Button>
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}

export function LoginToReserve({ next }: { next: string }) {
  return (
    <p className="mt-4 text-sm">
      예약하려면 <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold underline underline-offset-4" data-testid="reservation-login">로그인</Link>이 필요해요.
    </p>
  );
}
