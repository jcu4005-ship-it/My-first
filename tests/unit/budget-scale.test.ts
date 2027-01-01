import { describe, expect, it } from "vitest";

import { manToPos, posToMan, SCALE_END, stepMan } from "@/lib/plans/budget-scale";

describe("예산 선 눈금", () => {
  it("가운데가 1,000만원, 양 끝이 100만원과 5,000만원", () => {
    expect([posToMan(0), posToMan(SCALE_END / 2), posToMan(SCALE_END)]).toEqual([100, 1000, 5000]);
  });
  it("눈금의 금액은 자리로 바꿨다가 되돌려도 같다", () => {
    for (let m = 100; m <= 1000; m += 10) expect(posToMan(manToPos(m))).toBe(m);
    for (let m = 1000; m <= 5000; m += 100) expect(posToMan(manToPos(m))).toBe(m);
  });
  it("직접 적은 금액이 범위를 넘으면 선은 끝에 선다", () => {
    expect(manToPos(9000)).toBe(SCALE_END);
    expect(manToPos(30)).toBe(0);
  });
  it("한 칸씩: 1,000만원까지 10만원, 그 위는 100만원. 적은 금액에서는 다음 눈금으로", () => {
    expect([stepMan(500, true), stepMan(500, false)]).toEqual([510, 490]);
    expect([stepMan(1000, true), stepMan(1000, false)]).toEqual([1100, 990]);
    expect([stepMan(1234, true), stepMan(1234, false)]).toEqual([1300, 1200]);
    expect([stepMan(5000, true), stepMan(100, false)]).toEqual([5000, 100]);
  });
});
