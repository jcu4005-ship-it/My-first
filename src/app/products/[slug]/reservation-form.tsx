"use client";

import Link from "next/link";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";

import { requestReservationAction } from "./actions";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const label = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;

/** 예약 요청 폼: 열린 날짜 중 하나 + 옵션 + 요청 내용. 요청은 사업자가 수락해야 확정되고 결제는 없다 */
export function ReservationForm({ slug, days, options }: { slug: string; days: string[]; options: { name: string; extra_price: number }[] }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(requestReservationAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="reservation-form" className="mt-4 flex flex-col gap-5">
      <input type="hidden" name="slug" value={slug} />
      <fieldset>
        <legend className="text-sm font-semibold">날짜를 골라 주세요</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {days.slice(0, 60).map((d) => (
            <label key={d} className="cursor-pointer border px-3 py-2 text-sm has-[:checked]:border-foreground has-[:checked]:bg-notice" data-testid="reservation-day" data-day={d}>
              <input type="radio" name="day" value={d} required className="sr-only" />
              {label(d)}
            </label>
          ))}
        </div>
      </fieldset>
      {options.length > 0 && (
        <fieldset>
          <legend className="text-sm font-semibold">옵션 (선택)</legend>
          <div className="mt-2 flex flex-col gap-2">
            {options.map((o) => (
              <label key={o.name} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="options" value={o.name} className="size-4" />
                <span>{o.name}</span>
                <span className="text-muted-foreground">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <label htmlFor="reservation-note" className="text-sm font-semibold">사업자에게 전할 내용 (선택)</label>
        <textarea id="reservation-note" name="note" rows={4} maxLength={1000} placeholder="행사 장소, 인원, 원하는 분위기 등을 적어 주세요" className="mt-2 w-full border border-border bg-card p-3 text-sm" />
      </div>
      <p className="text-xs text-muted-foreground">요청은 사업자가 수락하면 확정돼요. 지금은 결제가 없고, 금액은 상담으로 정해져요. 연락처는 보내지 않아요.</p>
      <div>
        <Button type="submit" disabled={pending} data-testid="reservation-submit">{pending ? "요청 중…" : "예약 요청하기"}</Button>
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}

export function LoginToReserve({ next }: { next: string }) {
  return (
    <p className="mt-4 text-sm">
      예약을 요청하려면 <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold underline underline-offset-4" data-testid="reservation-login">로그인</Link>이 필요해요.
    </p>
  );
}
