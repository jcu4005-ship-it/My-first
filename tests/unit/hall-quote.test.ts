import { describe, expect, it } from "vitest";

import type { HallInfo } from "@/lib/products/hall-info";
import { canHost, guestRange, hallTotal, listQuote } from "@/lib/products/hall-quote";

const hall = (x: Partial<HallInfo> = {}): HallInfo => ({ region: "서울", district: "구로구", seats: 220, max_guests: 500, min_guarantee: 200, meal_type: "buffet", meal_price: 70_000, rental_price: 3_000_000, interval_min: 120, ...x });

describe("웨딩홀 예상 총액", () => {
  it("하객이 최소 보증보다 적거나 같으면 최소 보증만큼, 많으면 하객 수만큼 식대를 낸다", () => {
    expect(hallTotal(hall(), 150)).toBe(17_000_000);
    expect(hallTotal(hall(), 200)).toBe(17_000_000);
    expect(hallTotal(hall(), 250)).toBe(20_500_000);
  });
  it("대관료·식대·최소 보증 가운데 하나라도 없으면 총액을 만들지 않는다. 대관료 0원은 없는 값이 아니다", () => {
    for (const k of ["rental_price", "meal_price", "min_guarantee"] as const) {
      expect(hallTotal(hall({ [k]: null }), 250)).toBeNull();
      expect(listQuote(hall({ [k]: null })).text).toBe("가격 상담");
    }
    expect(listQuote(null).text).toBe("가격 상담");
    expect(hallTotal(hall({ rental_price: 0 }), 200)).toBe(14_000_000);
  });
  it("하객 수는 최소 보증 인원에서 시작하고 최대 인원을 넘지 않는다", () => {
    expect(guestRange(hall())).toEqual({ start: 200, min: 50, max: 500 });
    expect(guestRange(hall({ min_guarantee: 30, max_guests: 60 }))).toEqual({ start: 30, min: 30, max: 60 });
  });
  it("목록은 200명 기준, 최소 보증이 더 많으면 그 인원, 최대 인원이 더 적으면 최대 인원으로 적는다", () => {
    expect(listQuote(hall()).text).toBe("하객 200명 기준 1,700만원");
    expect(listQuote(hall({ min_guarantee: 300 })).text).toBe("하객 300명 기준 2,400만원");
    expect(listQuote(hall({ min_guarantee: 50, max_guests: 100 })).text).toBe("하객 100명 기준 1,000만원");
    expect(listQuote(hall(), 250)).toEqual({ total: 20_500_000, text: "하객 250명 기준 2,050만원" });
  });
  it("받을 수 없는 인원을 고르면 빼고, 최대 인원을 모르면 남긴다", () => {
    expect([canHost(hall(), 500), canHost(hall({ max_guests: 300 }), 400), canHost(hall({ max_guests: null }), 400)]).toEqual([true, false, true]);
  });
});
