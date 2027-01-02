"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Steps } from "@/components/layout/steps";
import { VenueCheck } from "@/components/layout/venue-check";
import { EventInfoFields } from "@/components/reservations/event-info-fields";
import { formatPrice } from "@/lib/format";
import { groupByMonth } from "@/lib/products/schedule";

import { requestReservationAction } from "./actions";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const label = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;

/** 예약 받는 날짜 달력. 로그인 전과 뒤에 같은 모양으로 쓴다 (J5) */
function DayCalendar({ days, first, children }: { days: string[]; /** 이미 고른 날짜 */ first?: string; children: (day: string, n: number) => React.ReactNode }) {
  const months = groupByMonth(days);
  const start = first ? Math.max(0, months.findIndex((g) => g.month === first.slice(0, 7))) : 0;
  const [range, setRange] = useState([start, first ? start : Math.min(months.length - 1, 2)]); // 달력은 세 달까지만 먼저. 날짜를 고르고 왔으면 그 달만
  return (
    <>
      {range[0] > 0 && <button type="button" className="btn mt-4 w-full" onClick={() => setRange([0, range[1]])} data-testid="days-before">더 이른 날짜 보기</button>}
      {months.slice(range[0], range[1] + 1).map((g) => {
        const [y, m] = [Number(g.month.slice(0, 4)), Number(g.month.slice(5))];
        const open = new Set(g.days);
        return (
          <div key={g.month} className="mt-5">
            <p className="text-center text-[18px] font-semibold">{y}년 {m}월</p>
            <div aria-hidden className="mt-3 grid grid-cols-7 text-center text-[14px] text-muted-foreground">{WEEKDAY.map((w) => <span key={w}>{w}</span>)}</div>
            <div className="mt-1 grid grid-cols-7 gap-y-1">
              {Array.from({ length: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() }, (_, i) => <span key={`b${i}`} />)}
              {Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
                const d = `${g.month}-${String(i + 1).padStart(2, "0")}`;
                return open.has(d) ? <Fragment key={d}>{children(d, i + 1)}</Fragment> : <span key={d} aria-hidden className="flex min-h-12 items-center justify-center text-[16px] text-[#a9a198] tabular-nums">{i + 1}</span>;
              })}
            </div>
          </div>
        );
      })}
      {range[1] < months.length - 1 && <button type="button" className="btn mt-4 w-full" onClick={() => setRange([range[0], Math.min(months.length - 1, range[1] + 3)])} data-testid="days-after">더 늦은 날짜 보기</button>}
    </>
  );
}

/** 로그인 전: 날짜를 누르면 그 날짜를 들고 로그인으로 간다. 돌아오면 골라져 있다 */
export function LoginDays({ days, href, picked }: { days: string[]; /** 이 상품의 주소 */ href: string; picked?: string }) {
  return (
    <div data-testid="login-days">
      <p className="mt-2 text-[16px] break-keep text-muted-foreground">날짜를 누르면 로그인한 뒤 그 날짜로 이어집니다.</p>
      <DayCalendar days={days} first={picked}>
        {(d, n) => <Link href={`/login?next=${encodeURIComponent(`${href}${href.includes("?") ? "&" : "?"}day=${d}`)}`} prefetch={false} aria-label={`${label(d)} 로그인하고 예약하기`} className="day" data-testid="reservation-day" data-day={d}><span data-on={d === picked || undefined}><span aria-hidden className="tabular-nums">{n}</span></span></Link>}
      </DayCalendar>
    </div>
  );
}

/** 예약 요청 폼: 열린 날짜 중 하나 + 옵션 + 요청 내용. 금액은 안내용이고 실제 금액은 DB가 계산한다 */
export function ReservationForm({ slug, days, picked: first, options, basePrice, payNow, deadline, venueCheck, priceName, hall, region }: { hall: boolean; /** 목록에서 고르고 온 지역 */ region?: string; /** 웨딩홀: 이 금액이 예상 총액이 아니라 계약금임을 적는다 */ priceName?: string; venueCheck: boolean; slug: string; /** 목록에서 고르고 온 날짜. 예약을 받는 날일 때만 */ picked?: string; days: string[]; basePrice: number; payNow: boolean; /** 48시간 답변 기한이 켜져 있는지 */ deadline: boolean; options: { name: string; extra_price: number }[] }) {
  const [day, setDay] = useState(first ?? "");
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
      <Steps now={day ? 2 : 1} labels={["날짜", "정보", "신청"]} />
      <fieldset>
        <legend className="text-sm font-semibold">날짜를 골라 주세요</legend>
        <DayCalendar days={days} first={first}>
          {(d, n) => (
            <label className="day" data-testid="reservation-day" data-day={d}>
              <span><input type="radio" name="day" value={d} required defaultChecked={d === day} aria-label={label(d)} onChange={() => setDay(d)} /><span aria-hidden className="tabular-nums">{n}</span></span>
            </label>
          )}
        </DayCalendar>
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
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">행사 시간과 장소 (정한 것만)</legend>
        <EventInfoFields hall={hall} region={region} />
      </fieldset>
      <div>
        <label htmlFor="reservation-note" className="text-sm font-semibold">메이트에게 전할 내용 (선택)</label>
        <textarea id="reservation-note" name="note" rows={4} maxLength={1000} placeholder="인원, 원하는 분위기 등을 적어 주세요" className="mt-2 w-full py-3 text-sm" />
      </div>
      <div className="text-sm leading-relaxed text-muted-foreground">
        <h3 className="text-[18px]! font-semibold! text-foreground">신청하기 전에</h3>
        <dl className="ledger mt-2" data-testid="before-request">
          <div><dt>지금 내는 금액</dt><dd>없음</dd></div>
          <div><dt>확정되는 때</dt><dd className="shrink! text-right break-keep">{payNow ? "메이트가 수락하고 24시간 안에 결제하면" : "메이트가 수락하면"}</dd></div>
          <div><dt>메이트 답변</dt><dd className="shrink! text-right break-keep">{deadline ? "늦어도 48시간 안에. 답이 없으면 요청을 마감합니다" : "답이 오면 알림으로 알려 드립니다"}</dd></div>
          <div><dt>최종 금액</dt><dd className="shrink! text-right break-keep">위 금액과 다르면 동의한 뒤에만 확정됩니다</dd></div>
          <div><dt>내 연락처</dt><dd className="shrink! text-right break-keep">보내지 않습니다</dd></div>
        </dl>
        <a href="#cancellation" className="btn mt-4">취소·변경 정책 보기</a>
      </div>
      {venueCheck && <VenueCheck />}
      {/* 날짜를 고르면 다음에 누를 버튼이 늘 화면 아래에 보이게 붙여 둔다 */}
      <div className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 border-t border-border bg-background px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:px-0">
        <div className="flex items-end justify-between gap-3">
          <span className="min-w-0 text-[16px]">{day ? <strong className="font-semibold!">{label(day)}</strong> : (priceName ?? "예상 금액")}{day && <span className="block text-[14px] text-muted-foreground">{priceName ?? "예상 금액"}</span>}{picked.length > 0 && <span className="block text-[14px] text-muted-foreground">옵션 {picked.length}개 포함</span>}</span>
          <strong className="text-[20px] leading-none font-semibold! tabular-nums" data-testid="reservation-total" aria-live="polite">{formatPrice(total)}</strong>
        </div>
        <SubmitButton pending={pending} label="예약 신청하기" busyLabel="예약 신청 중…" disabled={!day} className="w-full" aria-describedby={day ? undefined : "reservation-why"} data-testid="reservation-submit" />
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
