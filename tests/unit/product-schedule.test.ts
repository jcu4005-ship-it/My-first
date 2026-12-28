import { describe, expect, it } from "vitest";

import { addDays, addMonths, clampMonth, groupByMonth, isValidIsoDay, kstToday, monthGrid, pickValidDays } from "@/lib/products/schedule";

describe("가용일 달력 계산", () => {
  it("실제 있는 날짜만 통과시킨다", () => {
    expect(isValidIsoDay("2027-02-28")).toBe(true);
    expect(isValidIsoDay("2028-02-29")).toBe(true);
    expect(isValidIsoDay("2027-02-29")).toBe(false);
    expect(isValidIsoDay("2027-13-01")).toBe(false);
    expect(isValidIsoDay("2027-1-1")).toBe(false);
    expect(isValidIsoDay("abc")).toBe(false);
  });

  it("한국 날짜 기준으로 오늘을 구한다 (UTC 15시 = 한국 다음 날 0시)", () => {
    expect(kstToday(new Date("2026-12-28T14:59:00Z"))).toBe("2026-12-28");
    expect(kstToday(new Date("2026-12-28T15:00:00Z"))).toBe("2026-12-29");
  });

  it("날짜·달 더하기가 해를 넘어도 맞다", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });

  it("month 값을 이번 달~12개월 뒤로 맞춘다", () => {
    expect(clampMonth(undefined, "2026-12-28")).toBe("2026-12");
    expect(clampMonth("2026-01", "2026-12-28")).toBe("2026-12");
    expect(clampMonth("2030-01", "2026-12-28")).toBe("2027-12");
    expect(clampMonth("2027-03", "2026-12-28")).toBe("2027-03");
    expect(clampMonth("2027-99", "2026-12-28")).toBe("2026-12");
    expect(clampMonth("<script>", "2026-12-28")).toBe("2026-12");
  });

  it("달력은 일요일부터 시작하는 7칸 주 단위다", () => {
    const weeks = monthGrid("2026-12"); // 2026-12-01은 화요일
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0].slice(0, 2)).toEqual([null, null]);
    expect(weeks[0][2]).toBe("2026-12-01");
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("폼 날짜를 걸러 낸다: 형식·범위·중복", () => {
    const today = "2026-12-28";
    expect(pickValidDays(["2026-12-30", "2026-12-30", "2026-12-27", "2028-01-01", "x", "2027-02-30", "2026-12-29"], today)).toEqual(["2026-12-29", "2026-12-30"]);
    expect(pickValidDays(["2026-12-28", "2027-12-28"], today)).toEqual(["2026-12-28", "2027-12-28"]);
  });

  it("열린 날짜를 달별로 묶는다", () => {
    expect(groupByMonth(["2026-12-30", "2026-12-31", "2027-01-02"])).toEqual([
      { month: "2026-12", days: ["2026-12-30", "2026-12-31"] },
      { month: "2027-01", days: ["2027-01-02"] },
    ]);
  });
});
