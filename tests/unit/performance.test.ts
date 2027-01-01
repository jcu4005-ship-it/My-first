import { describe, expect, it } from "vitest";

import { byMonth, replyText, score } from "@/lib/products/performance";

const r = (id: string, status: "requested" | "accepted" | "declined" | "cancelled", day: string, hours: number | null = null) => ({ id, product_id: "p", status, event_day: day, is_past: false, requested_at: "2027-01-01T00:00:00Z", responded_at: hours === null ? null : new Date(Date.parse("2027-01-01T00:00:00Z") + hours * 3_600_000).toISOString() });
const pay = new Map([["a", { amount: 300_000 }], ["b", { amount: 500_000 }], ["c", { amount: 900_000 }]]);

describe("메이트 성과", () => {
  it("확정 금액은 확정된 예약만 더하고, 비율은 결과가 나온 요청으로만 계산한다", () => {
    const s = score([r("a", "accepted", "2027-03-01", 2), r("b", "accepted", "2027-05-01", 6), r("c", "declined", "2027-05-02", 10), r("d", "requested", "2027-06-01")], pay, [{ rating: 5 }, { rating: 4 }]);
    expect(s).toMatchObject({ requests: 4, waiting: 1, confirmed: 2, declined: 1, amount: 800_000, rate: 67, replyHours: 6, reviews: 2, avg: 4.5 });
  });
  it("자료가 없으면 0%나 0점으로 꾸미지 않고 비워 둔다", () => {
    expect(score([r("d", "requested", "2027-06-01")], pay, [])).toMatchObject({ rate: null, replyHours: null, avg: null });
    expect(byMonth([], pay)).toEqual([]);
  });
  it("달 사이의 빈 달은 0으로 채운다 (해가 바뀌어도)", () => {
    expect(byMonth([r("a", "accepted", "2026-11-10"), r("b", "accepted", "2027-01-10")], pay).map((m) => [m.month, m.count])).toEqual([["2026-11", 1], ["2026-12", 0], ["2027-01", 1]]);
  });
  it("답변 시간은 읽기 쉬운 단위로", () => expect([0.4, 5.2, 72].map(replyText)).toEqual(["1시간 안", "약 5시간", "약 3일"]));
});
