import { describe, expect, it } from "vitest";

import { addSeen, isBot, viewSummary } from "@/lib/products/views";

describe("상품 조회 수", () => {
  it("로봇과 자동 도구는 세지 않는다", () => {
    for (const a of [null, "", "curl/8.5.0", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd) crawler", "facebookexternalhit/1.1 (+http://www.facebook.com)", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/140.0"]) expect(isBot(a), String(a)).toBe(true);
    for (const a of ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 11.0.0"]) expect(isBot(a), a).toBe(false);
  });
  it("같은 브라우저는 상품마다 하루에 한 번만 센다", () => {
    const a = addSeen(undefined, "p1", "2027-01-01")!;
    expect(a).toBe("2027-01-01|p1");
    expect(addSeen(a, "p1", "2027-01-01")).toBeNull();
    expect(addSeen(a, "p2", "2027-01-01")).toBe("2027-01-01|p1|p2");
    expect(addSeen(a, "p1", "2027-01-02")).toBe("2027-01-02|p1"); // 날이 바뀌면 새로
    expect(addSeen(["2027-01-01", ...Array.from({ length: 60 }, (_, i) => `x${i}`)].join("|"), "new", "2027-01-01")).toBeNull();
  });
  it("기록이 없으면 숫자를 만들지 않고, 기록이 있으면 빈 날만 0으로 채운다", () => {
    expect(viewSummary([], "p", ["2027-01-02", "2027-01-01"])).toBeNull();
    const rows = [{ product_id: "p", day: "2027-01-02", views: 3 }, { product_id: "p", day: "2026-12-10", views: 4 }, { product_id: "other", day: "2027-01-02", views: 9 }];
    expect(viewSummary(rows, "p", ["2027-01-02", "2027-01-01"])).toEqual({ week: [{ day: "2027-01-02", views: 3 }, { day: "2027-01-01", views: 0 }], week_total: 3, month_total: 7 });
  });
});
