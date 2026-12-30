import { describe, expect, it } from "vitest";

import { budgetNote, composePlans, replaceInSelection, selectionTotal, type PlanCandidate } from "@/lib/plans/compose";
import { parsePlanInput } from "@/lib/plans/input";

const c = (slug: string, covers: string[], price: number, extra: Partial<PlanCandidate> = {}): PlanCandidate => ({
  slug, covers, starting_price: price, title: slug, summary: "", price_note: "", price_type: "fixed", service_duration: "", style_hits: 0, review_count: 0, rating_avg: null,
  provider_name: slug, provider_slug: slug, cover_path: null, team: [], options: [], ...extra,
});
const NEED = ["emcee", "photo", "singer"];

describe("행사 맞춤 구성 계산", () => {
  it("지시서 예시: 50 + 100 + 30 = 180만원, 예산 200만원이면 20만원이 남는다", () => {
    const { combos, missing } = composePlans([c("mc", ["emcee"], 500_000), c("ph", ["photo"], 1_000_000), c("si", ["singer"], 300_000)], NEED, 2_000_000);
    expect(missing).toEqual([]);
    expect(combos).toHaveLength(1);
    expect(combos[0]).toMatchObject({ total: 1_800_000, remaining: 200_000 });
    expect(budgetNote(combos[0].total, 2_000_000)?.text).toBe("예산에서 200,000원 남아요");
  });

  it("가장 싼 구성만이 아니라 잘 맞는 구성과 예산을 넉넉히 쓰는 구성을 함께 보여 준다", () => {
    const pool = [c("cheap", ["emcee"], 100_000), c("fit", ["emcee"], 300_000, { style_hits: 2 }), c("premium", ["emcee"], 450_000)];
    const { combos } = composePlans(pool, ["emcee"], 500_000);
    expect(combos.map((x) => [x.key, x.slugs[0]])).toEqual([["best", "fit"], ["saver", "cheap"], ["rich", "premium"]]);
  });

  it("예산을 넘는 상품은 추천에서 빠지고, 모두 넘으면 가장 낮은 구성을 넘은 금액과 함께 보여 준다", () => {
    const pool = [c("a", ["emcee"], 700_000), c("b", ["emcee"], 900_000)];
    expect(composePlans(pool, ["emcee"], 800_000).combos.every((x) => x.total <= 800_000)).toBe(true);
    const over = composePlans(pool, ["emcee"], 500_000).combos;
    expect(over).toHaveLength(1);
    expect(over[0]).toMatchObject({ key: "over", total: 700_000, remaining: -200_000 });
  });

  it("팀 상품은 여러 분야를 한 번에 채우고, 같은 분야를 두 번 넣지 않는다", () => {
    const pool = [c("team", ["emcee", "singer"], 600_000), c("mc", ["emcee"], 500_000), c("si", ["singer"], 300_000), c("ph", ["photo"], 1_000_000)];
    const { combos } = composePlans(pool, NEED, null);
    expect([...combos.find((x) => x.key === "saver" || x.key === "best")!.slugs].sort()).toEqual(["ph", "team"]);
    for (const x of combos) {
      const covers = x.slugs.flatMap((s) => pool.find((p) => p.slug === s)!.covers);
      expect(new Set(covers).size).toBe(covers.length);
    }
  });

  it("상품이 없는 분야는 지어내지 않고 없다고 알린다", () => {
    expect(composePlans([c("mc", ["emcee"], 1)], NEED, null)).toMatchObject({ missing: ["photo", "singer"], combos: [{ slugs: ["mc"] }] });
    expect(composePlans([], NEED, 100)).toEqual({ combos: [], missing: NEED });
  });

  it("후보가 많아도 금방 끝난다", () => {
    const cats = ["a", "b", "c", "d", "e"];
    const pool = cats.flatMap((k) => Array.from({ length: 20 }, (_, i) => c(`${k}${i}`, [k], 100_000 + i)));
    const t = Date.now();
    expect(composePlans(pool, cats, null).combos[0].slugs).toHaveLength(5);
    expect(Date.now() - t).toBeLessThan(2_000);
  });

  it("상품을 바꾸면 같은 분야 상품만 빠지고, 옵션을 더한 합계가 맞다", () => {
    const pool = [c("team", ["emcee", "singer"], 600_000), c("mc", ["emcee"], 500_000, { options: [{ name: "리허설", extra_price: 50_000 }] }), c("si", ["singer"], 300_000), c("ph", ["photo"], 1_000_000)];
    expect(replaceInSelection(["mc", "si", "ph"], pool[0], pool)).toEqual(["ph", "team"]);
    expect(selectionTotal([{ slug: "mc", options: ["리허설", "없는 옵션"] }, { slug: "ph", options: [] }], pool)).toBe(1_550_000);
  });
});

describe("행사 조건 입력", () => {
  const allowed = { eventTypes: ["wedding"], categories: ["emcee", "photo"] };
  const ok = { event: "wedding", day: "2027-03-01", region: "서울", c: ["emcee", "photo", "emcee"], budget: "1,200" };
  it("올바른 입력을 읽는다", () => {
    expect(parsePlanInput(ok, allowed, "2027-01-01")).toMatchObject({ submitted: true, errors: [], input: { categories: ["emcee", "photo"], budget: 12_000_000 } });
  });
  it("지난 날짜, 모르는 분야, 이상한 예산을 막는다", () => {
    const r = parsePlanInput({ ...ok, day: "2026-12-31", c: "hacker", budget: "-5" }, allowed, "2027-01-01");
    expect(r.errors).toHaveLength(3);
  });
  it("처음 열었을 때는 오류를 보이지 않는다", () => {
    expect(parsePlanInput({}, allowed, "2027-01-01")).toMatchObject({ submitted: false, errors: [] });
  });
});
