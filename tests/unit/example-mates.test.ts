import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { EXAMPLE_MATES } from "@/config/example-mates";
import { homeServices } from "@/config/wedding";
import { hallTotal } from "@/lib/products/hall-quote";

describe("예시 메이트", () => {
  const all = Object.values(EXAMPLE_MATES).flat();
  it("홈에 보이는 웨딩 직군에는 모두 예시가 두 개씩 있다", () => {
    const slugs = Object.keys(EXAMPLE_MATES).map((slug) => ({ slug }));
    expect(homeServices("wedding", slugs).shown).toHaveLength(11);
    for (const rows of Object.values(EXAMPLE_MATES)) expect(rows).toHaveLength(2);
  });
  it("사진 파일이 실제로 있고, 후기나 평점을 지어내지 않는다", () => {
    for (const m of all) if (m.photo) expect(existsSync(`public/images/mood/${m.photo[0]}.webp`)).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/후기|평점|리뷰|별점|경력|\d+년/);
  });
  it("웨딩홀 예시는 총액을 계산할 수 있다", () => {
    expect(EXAMPLE_MATES.wedding_hall.map((m) => hallTotal(m.hall!.info, 200))).toEqual([17_000_000, 14_600_000]);
  });
});
