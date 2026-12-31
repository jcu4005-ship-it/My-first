"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Steps } from "@/components/layout/steps";
import { VenueCheck } from "@/components/layout/venue-check";
import { formatPrice } from "@/lib/format";
import { groupByMonth } from "@/lib/products/schedule";

import { requestReservationAction } from "./actions";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const label = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;

/** 예약 요청 폼: 열린 날짜 중 하나 + 옵션 + 요청 내용. 금액은 안내용이고 실제 금액은 DB가 계산한다 */
export function ReservationForm({ slug, days, options, basePrice, payNow, venueCheck, priceName }: { /** 웨딩홀: 이 금액이 예상 총액이 아니라 계약금임을 적는다 */ priceName?: string; venueCheck: boolean; slug: string; days: string[]; basePrice: number; payNow: boolean; options: { name: string; extra_price: number }[] }) {
  const [day, setDay] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const total = basePrice + options.filter((o) => picked.includes(o.name)).reduce((n, o) => n + o.extra_price, 0);
  const [state, { action, onSubmit }, pending] = useDirectFormAction(requestReservationAction);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { // 화면이 준비되기 전에 고른 날짜도 놓치지 않는다
    const early = ref.current?.querySelector<HTMLInputElement>("input[name=day]:checked");
    if (early) setDay(early.value);
  }, []);
  return (
    <form ref={ref} action={action} onSubmit={onSubmit} data-testid="reservation-form" className="mt-4 flex flex-col gap-5">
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
              <div className="mt-1 grid grid-cols-7 gap-y-1">
                {Array.from({ length: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
                  const d = `${g.month}-${String(i + 1).padStart(2, "0")}`;
                  return open.has(d) ? (
                    <label key={d} className="day" data-testid="reservation-day" data-day={d}>
                      <span><input type="radio" name="day" value={d} required aria-label={label(d)} onChange={() => setDay(d)} /><span aria-hidden className="tabular-nums">{i + 1}</span></span>
                    </label>
                  ) : <span key={d} aria-hidden className="flex min-h-12 items-center justify-center text-[15px] text-[#a9a198] tabular-nums">{i + 1}</span>;
                })}
              </div>
            </div>
          );
        })}
      </fieldset>
      {options.length > 0 && (
        <fieldset>
          <legend className="text-sm font-semibold">옵션 (선택)</legend>
          <div className="mt-1 flex flex-col">
            {options.map((o) => (
              <label key={o.name} className="opt">
                <input type="checkbox" name="options" value={o.name} onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, o.name] : prev.filter((x) => x !== o.name)))} />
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
      <div className="text-sm leading-relaxed text-muted-foreground">
        <p>{payNow ? "다음 화면에서 금액을 확인하고 결제하면 예약이 확정돼요." : "지금은 결제 없이 예약을 신청해요. 메이트가 수락하면 확정되고, 최종 금액은 메이트와 확인해요."} 연락처는 보내지 않아요.</p>
        <a href="#cancellation" className="btn mt-3">취소·변경 정책 보기</a>
      </div>
      {venueCheck && <VenueCheck />}
      {/* 날짜를 고르면 다음에 누를 버튼이 늘 화면 아래에 보이게 붙여 둔다 */}
      <div className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 border-t border-border bg-background px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:px-0">
        <div className="flex items-end justify-between gap-3">
          <span className="min-w-0 text-[15px]">{day ? <strong className="font-semibold!">{label(day)}</strong> : (priceName ?? "합계")}{day && priceName && <span className="block text-[13px] text-muted-foreground">{priceName}</span>}{picked.length > 0 && <span className="block text-[13px] text-muted-foreground">옵션 {picked.length}개 포함</span>}</span>
          <strong className="text-[22px] leading-none font-semibold! tabular-nums" data-testid="reservation-total" aria-live="polite">{formatPrice(total)}</strong>
        </div>
        <SubmitButton pending={pending} label={payNow ? "예약하고 결제하기" : "예약 신청하기"} busyLabel="예약 신청 중…" disabled={!day} className="w-full" aria-describedby={day ? undefined : "reservation-why"} data-testid="reservation-submit" />
        {!day && <p id="reservation-why" className="text-[14px]">날짜를 먼저 골라 주세요.</p>}
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}

export function LoginToReserve({ next }: { next: string }) {
  return (
    <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-1 mt-5 w-full" data-testid="reservation-login">로그인하고 예약하기</Link>
  );
}
