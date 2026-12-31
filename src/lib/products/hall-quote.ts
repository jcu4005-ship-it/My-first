import { HALL } from "@/config/wedding";
import { shortWon } from "@/lib/plans/compose";

import type { HallInfo } from "./hall-info";

/** 웨딩홀 예상 총액 (D-058). 안내로만 보여 준다. 실제로 결제하는 금액(계약금 = 기본 가격)과 섞지 않는다 */
export const isHall = (p: { category_slug?: string; services?: { slug: string }[]; covers?: string[] }) =>
  p.category_slug === HALL || Boolean(p.services?.some((s) => s.slug === HALL)) || Boolean(p.covers?.includes(HALL));
/** 웨딩홀의 기본 가격은 예약할 때 결제하는 계약금이다 */
export const basePriceLabel = (hall: boolean, priceType?: string) => (priceType === "consult" ? "상담 가격" : hall ? "계약금" : "기본 가격");

export const GUEST_STEP = 10;
const FEWEST = 50;
/** 메이트 목록에서 하객 수를 고르지 않았을 때의 기준 */
const LIST_GUESTS = 200;

/** 1인 식대는 최소 보증 인원보다 적게 낼 수 없다 */
export const mealTotal = (mealPrice: number, minGuarantee: number, guests: number) => mealPrice * Math.max(guests, minGuarantee);

/** 대관료 + 1인 식대 × max(하객 수, 최소 보증 인원). 셋 중 하나라도 없으면 지어내지 않고 null */
export function hallTotal(i: HallInfo | null | undefined, guests: number): number | null {
  if (!i || i.rental_price == null || i.meal_price == null || i.min_guarantee == null) return null;
  return i.rental_price + mealTotal(i.meal_price, i.min_guarantee, guests);
}

/** 하객 수 고르기의 처음 값(최소 보증 인원)과 위아래 끝 */
export function guestRange(i: HallInfo): { start: number; min: number; max: number } {
  const max = i.max_guests ?? 10_000;
  const start = Math.min(i.min_guarantee ?? LIST_GUESTS, max);
  return { start, min: Math.min(FEWEST, start), max };
}

/** 목록에 적는 예상 총액. 고른 하객 수(없으면 200명)를 기준으로 하되 최소 보증보다 적거나 최대 인원보다 많게 적지 않는다 */
export function listQuote(i: HallInfo | null | undefined, guests = LIST_GUESTS): { total: number | null; text: string } {
  const basis = Math.max(Math.min(guests, i?.max_guests ?? guests), i?.min_guarantee ?? 0);
  const total = hallTotal(i, basis);
  return { total, text: total === null ? "가격 상담" : `하객 ${basis.toLocaleString("ko-KR")}명 기준 ${shortWon(total)}` };
}

/** 고른 하객 수를 받을 수 없다고 적은 곳만 뺀다. 최대 인원을 적지 않은 곳은 알 수 없으므로 남긴다 */
export const canHost = (i: HallInfo | null | undefined, guests: number) => i?.max_guests == null || i.max_guests >= guests;

/** 이름 아래 한 줄: 서울 구로구, 좌석 220명, 예식 간격 120분 */
export const hallLine = (i: HallInfo | null | undefined, interval = true) =>
  i ? [[i.region, i.district].filter(Boolean).join(" "), i.seats && `좌석\u00a0${i.seats.toLocaleString("ko-KR")}명`, interval && i.interval_min && `예식 간격\u00a0${i.interval_min}분`].filter(Boolean).join(", ") : "";
