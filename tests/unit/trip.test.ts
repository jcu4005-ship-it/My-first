import { describe, expect, it } from "vitest";

import { readTrip, withTrip } from "@/lib/trip";

describe("고른 날짜와 지역 들고 가기", () => {
  it("지난 날짜, 없는 날짜, 모르는 지역은 버린다", () => {
    expect(readTrip({ day: "2027-05-01", region: "세종" }, "2027-01-01")).toEqual({ day: "2027-05-01", region: "세종" });
    expect(readTrip({ day: "2026-12-31", region: "화성시" }, "2027-01-01")).toEqual({});
    expect(readTrip({ day: "2027-02-31", region: ["세종"] }, "2027-01-01")).toEqual({});
  });
  it("주소에 이미 있는 값 뒤에 붙인다", () => {
    expect(withTrip("/products/a", {})).toBe("/products/a");
    expect(withTrip("/products/a", { day: "2027-05-01" })).toBe("/products/a?day=2027-05-01");
    expect(withTrip("/providers?event=wedding", { region: "세종" })).toBe(`/providers?event=wedding&region=${encodeURIComponent("세종")}`);
  });
});
