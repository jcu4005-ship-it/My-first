"use client";

import { createContext, useContext, useState } from "react";

import { formatPrice } from "@/lib/format";
import type { HallInfo } from "@/lib/products/hall-info";
import { GUEST_STEP, guestRange, hallTotal, mealTotal } from "@/lib/products/hall-quote";

const Quote = createContext<{ info: HallInfo; guests: number; setGuests: (n: number) => void } | null>(null);

/** 하객 수를 화면의 예상 총액 자리들이 함께 쓴다 */
export function HallQuoteProvider({ info, children }: { info: HallInfo | null | undefined; children: React.ReactNode }) {
  const [guests, setGuests] = useState(info ? guestRange(info).start : 0);
  return <Quote.Provider value={info ? { info, guests, setGuests } : null}>{children}</Quote.Provider>;
}

const Line = ({ name, value, item }: { name: string; value: string; item: string }) => (
  <div className="flex justify-between gap-4 border-b border-border py-3.5 leading-[1.55]" data-item={item}><dt className="text-muted-foreground">{name}</dt><dd className="text-right font-medium!">{value}</dd></div>
);

/** 하객 수, 대관료, 식대, 최소 보증 안내. 총액을 계산할 수 없으면 아는 금액만 적는다 */
export function HallQuote({ total = false }: { /** 아래 고정 줄이 없는 곳에서는 총액을 여기에 적는다 */ total?: boolean }) {
  const q = useContext(Quote);
  if (!q) return null;
  const { info: i, guests, setGuests } = q;
  const { min, max } = guestRange(i);
  const known = hallTotal(i, guests) !== null;
  const people = (n: number) => `${n.toLocaleString("ko-KR")}명`;
  const step = "grid size-11 place-items-center text-[20px] leading-none active:bg-[#f6e6ea] disabled:text-[#b9b5ae]";
  const note = [
    i.min_guarantee && `최소 보증 ${people(i.min_guarantee)}. 하객이 더 적어도 ${people(i.min_guarantee)}분을 냅니다.`,
    i.max_guests && `최대\u00a0${people(i.max_guests)}까지\u00a0가능합니다.`,
  ].filter(Boolean).join(" ");
  return (
    <div className="mt-[26px]" data-testid="hall-quote">
      {known && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[20px] leading-[1.55] font-semibold! break-keep max-[374px]:text-[17px]">하객은 몇 분인가요?</span>
          <div className="flex shrink-0 items-center border border-[#77736d]!">
            <button type="button" className={step} aria-label={`${GUEST_STEP}명 줄이기`} disabled={guests <= min} onClick={() => setGuests(Math.max(min, guests - GUEST_STEP))}>−</button>
            <span className="w-16 text-center font-semibold!" aria-live="polite" data-testid="hall-guests">{people(guests)}</span>
            <button type="button" className={step} aria-label={`${GUEST_STEP}명 늘리기`} disabled={guests >= max} onClick={() => setGuests(Math.min(max, guests + GUEST_STEP))}>+</button>
          </div>
        </div>
      )}
      <dl className={known ? "mt-2.5" : ""}>
        {i.rental_price != null && <Line item="rental" name="대관료" value={i.rental_price === 0 ? "없음" : formatPrice(i.rental_price)} />}
        {i.meal_price != null && (known
          ? <Line item="meal" name={`식대, 1인 ${formatPrice(i.meal_price)}`} value={formatPrice(mealTotal(i.meal_price, i.min_guarantee ?? 0, guests))} />
          : <Line item="meal" name="식대 (1인)" value={formatPrice(i.meal_price)} />)}
      </dl>
      {total && known && <div className="pt-3"><HallTotal /></div>}
      {note && <p className="pt-3 text-[14px] leading-[1.55] break-keep text-muted-foreground" data-testid="hall-note">{note}</p>}
      {!known && <p className="pt-3 font-semibold!" data-testid="hall-no-total">총액은 상담 후 확정</p>}
    </div>
  );
}

/** 예상 총액 한 칸 (화면 아래 고정 줄, PC 옆 칸) */
export function HallTotal() {
  const q = useContext(Quote);
  const total = q && hallTotal(q.info, q.guests);
  return (
    <p className="min-w-0 flex-1" data-testid="hall-total">
      <span className="block text-[14px] leading-[1.55] text-muted-foreground">예상 총액</span>
      <span className="block text-[20px] leading-[1.55] font-semibold! tabular-nums max-[374px]:text-[18px]">{total == null ? <span className="text-[16px]">상담 후 확정</span> : formatPrice(total)}</span>
    </p>
  );
}
