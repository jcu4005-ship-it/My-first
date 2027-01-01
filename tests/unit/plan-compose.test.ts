import { describe, expect, it } from "vitest";

import { budgetNote, buildPlanTable, pickPlan, selectionTotal, shortWon, splitByPins, type PlanCandidate } from "@/lib/plans/compose";
import { parsePlanInput } from "@/lib/plans/input";

const c = (slug: string, covers: string[], price: number, extra: Partial<PlanCandidate> = {}): PlanCandidate => ({
  slug, covers, starting_price: price, title: slug, summary: "", price_note: "", price_type: "fixed", service_duration: "", style_hits: 0, review_count: 0, rating_avg: null,
  provider_name: slug, provider_slug: slug, cover_path: null, team: [], options: [], ...extra,
});
const NEED = ["emcee", "photo", "singer"];

const pick = (pool: PlanCandidate[], need: string[], budget: number | null) => pickPlan(buildPlanTable(pool, need), budget);

describe("예산 구성 계산", () => {
  it("50 + 100 + 30 = 180만원, 예산 200만원", () => {
    const pool = [c("mc", ["emcee"], 500_000), c("ph", ["photo"], 1_000_000), c("si", ["singer"], 300_000)];
    expect(buildPlanTable(pool, NEED).missing).toEqual([]);
    expect(pick(pool, NEED, 2_000_000)).toMatchObject({ total: 1_800_000, over: false });
    expect(budgetNote(1_800_000, 2_000_000)?.text).toBe("예산에서 200,000원 남습니다");
    expect([shortWon(200_000), shortWon(12_345)]).toEqual(["20만원", "12,345원"]);
  });

  it("후기·어울림이 먼저이고, 같으면 예산을 넘지 않는 가장 가까운 구성을 고른다", () => {
    const pool = [c("cheap", ["emcee"], 100_000), c("mid", ["emcee"], 300_000), c("top", ["emcee"], 450_000)];
    expect([200_000, 300_000, 500_000].map((b) => pick(pool, ["emcee"], b)?.slugs[0])).toEqual(["cheap", "mid", "top"]);
    expect(pick([...pool, c("loved", ["emcee"], 200_000, { rating_avg: 4.9, review_count: 3 })], ["emcee"], 500_000)?.slugs).toEqual(["loved"]);
    expect(pick(pool, ["emcee"], null)?.slugs).toEqual(["cheap"]);
  });

  it("모두 예산을 넘으면 가장 낮은 금액을 고르고 넘었다고 알린다", () => {
    expect(pick([c("a", ["emcee"], 700_000), c("b", ["emcee"], 900_000)], ["emcee"], 500_000)).toEqual({ slugs: ["a"], total: 700_000, over: true });
  });

  it("팀 상품은 여러 분야를 한 번에 채우고, 같은 분야를 두 번 넣지 않는다", () => {
    const pool = [c("team", ["emcee", "singer"], 600_000), c("mc", ["emcee"], 500_000), c("si", ["singer"], 300_000), c("ph", ["photo"], 1_000_000)];
    expect([...pick(pool, NEED, null)!.slugs].sort()).toEqual(["ph", "team"]);
    for (const x of buildPlanTable(pool, NEED).rows) {
      const covers = x.slugs.flatMap((s) => pool.find((p) => p.slug === s)!.covers);
      expect(new Set(covers).size).toBe(covers.length);
    }
  });

  it("상품이 없는 분야는 지어내지 않고 없다고 알린다", () => {
    const t = buildPlanTable([c("mc", ["emcee"], 1)], NEED);
    expect(t.missing).toEqual(["photo", "singer"]);
    expect(pickPlan(t, null)?.slugs).toEqual(["mc"]);
    expect(pick([], NEED, 100)).toBeNull();
  });

  it("후보가 많아도 예산을 밀 때마다 바로 고른다", () => {
    const cats = ["a", "b", "c", "d", "e"];
    const pool = cats.flatMap((k) => Array.from({ length: 20 }, (_, i) => c(`${k}${i}`, [k], 100_000 + i)));
    const table = buildPlanTable(pool, cats);
    expect(pickPlan(table, null)?.slugs).toHaveLength(5);
    const t = performance.now();
    for (let i = 0; i < 20; i++) pickPlan(table, 500_000 + i);
    expect((performance.now() - t) / 20).toBeLessThan(50);
  });

  it("직접 고른 메이트는 그대로 두고 나머지 직군만 후보로 남긴다. 옵션을 더한 합계가 맞다", () => {
    const pool = [c("team", ["emcee", "singer"], 600_000), c("mc", ["emcee"], 500_000, { options: [{ name: "리허설", extra_price: 50_000 }] }), c("si", ["singer"], 300_000), c("ph", ["photo"], 1_000_000)];
    const a = splitByPins(pool, NEED, ["team"]);
    expect([a.pinned.map((x) => x.slug), a.need, a.pool.map((x) => x.slug)]).toEqual([["team"], ["photo"], ["ph"]]);
    // 직군에서 뺀 분야는 맡지 않는 것으로 본다
    expect(splitByPins(pool, ["emcee"], []).pool.map((x) => [x.slug, x.covers])).toEqual([["team", ["emcee"]], ["mc", ["emcee"]]]);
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
