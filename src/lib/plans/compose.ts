/**
 * 행사 맞춤 구성 계산 (서버·화면 공용, 순수 함수).
 * 메이트가 등록한 상품 가격만 쓴다. 가격을 추정하거나 없는 메이트를 만들지 않는다.
 */
export type PlanCandidate = {
  slug: string;
  title: string;
  summary: string;
  /** 이 상품이 맡는 분야 (팀 상품은 2개 이상) */
  covers: string[];
  starting_price: number;
  price_note: string;
  price_type: "fixed" | "consult";
  service_duration: string;
  style_hits: number;
  review_count: number;
  rating_avg: number | null;
  provider_name: string;
  provider_slug: string;
  cover_path: string | null;
  team: string[];
  options: { name: string; extra_price: number }[];
};

export type PlanCombo = {
  key: "best" | "saver" | "rich" | "over";
  title: string;
  reason: string;
  slugs: string[];
  total: number;
  /** 예산 - 총액. 예산이 없으면 null, 넘으면 음수 */
  remaining: number | null;
};

const MAX_COMBOS = 60_000;

/** 분야마다 정확히 하나씩, 같은 분야가 겹치지 않는 모든 조합 */
function enumerate(candidates: PlanCandidate[], need: string[]): PlanCandidate[][] {
  const out: PlanCandidate[][] = [];
  const walk = (left: string[], picked: PlanCandidate[]) => {
    if (out.length >= MAX_COMBOS) return;
    if (left.length === 0) {
      out.push(picked);
      return;
    }
    for (const c of candidates) {
      if (!c.covers.includes(left[0]) || !c.covers.every((x) => left.includes(x))) continue;
      walk(left.filter((x) => !c.covers.includes(x)), [...picked, c]);
    }
  };
  walk(need, []);
  return out;
}

const sum = (combo: PlanCandidate[]) => combo.reduce((n, c) => n + c.starting_price, 0);
/** 어울림 점수: 고른 분위기와 맞는 정도가 먼저, 그다음 실제 후기 평균 */
const fit = (combo: PlanCandidate[]) => combo.reduce((n, c) => n + c.style_hits * 10 + (c.rating_avg ?? 0), 0);

export function composePlans(candidates: PlanCandidate[], categories: string[], budget: number | null): { combos: PlanCombo[]; missing: string[] } {
  // 분야가 많으면 분야별 후보 수를 줄여 계산량을 제한한다 (후보는 어울리는 순서로 들어온다)
  const perCategory = categories.length >= 5 ? 8 : 12;
  const used = new Map<string, number>();
  const pool = candidates.filter((c) => {
    const n = used.get(c.covers[0]) ?? 0;
    used.set(c.covers[0], n + 1);
    return n < perCategory;
  });
  const covered = new Set(pool.flatMap((c) => c.covers));
  let need = categories.filter((c) => covered.has(c));
  let all = enumerate(pool, need);
  // 팀 상품끼리만 겹쳐 다 채울 수 없으면, 뒤쪽 분야부터 하나씩 빼고 구성한다
  while (all.length === 0 && need.length > 0) {
    need = need.slice(0, -1);
    all = enumerate(pool, need);
  }
  const missing = categories.filter((c) => !need.includes(c));
  if (need.length === 0) return { combos: [], missing };

  const scored = all.map((items) => ({ items, total: sum(items), fit: fit(items) }));
  const inBudget = budget === null ? scored : scored.filter((s) => s.total <= budget);
  const make = (key: PlanCombo["key"], title: string, reason: string, s: (typeof scored)[number]): PlanCombo => ({
    key, title, reason, slugs: s.items.map((i) => i.slug), total: s.total, remaining: budget === null ? null : budget - s.total,
  });
  const cheapest = (list: typeof scored) => list.reduce((a, b) => (b.total < a.total || (b.total === a.total && b.fit > a.fit) ? b : a));
  if (inBudget.length === 0) {
    return { combos: [make("over", "예산에 가장 가까운 구성", "예산 안에 들어오는 구성이 없어, 금액이 가장 낮은 구성을 보여 드려요.", cheapest(scored))], missing };
  }

  const best = inBudget.reduce((a, b) => (b.fit > a.fit || (b.fit === a.fit && b.total < a.total) ? b : a));
  const list = [
    make("best", "가장 잘 맞는 구성", best.items.some((i) => i.style_hits > 0) ? "고르신 분위기와 후기를 먼저 보고 골랐어요." : "후기와 가격을 함께 보고 골랐어요.", best),
    make("saver", "비용을 아끼는 구성", "조건에 맞는 상품 중 총액이 가장 낮아요.", cheapest(inBudget)),
  ];
  if (budget !== null) {
    const rich = inBudget.reduce((a, b) => (b.total > a.total || (b.total === a.total && b.fit > a.fit) ? b : a));
    list.push(make("rich", "예산을 넉넉히 쓰는 구성", "예산 안에서 가격대가 가장 높은 상품으로 채웠어요.", rich));
  }
  const seen = new Set<string>();
  return { combos: list.filter((c) => { const k = [...c.slugs].sort().join("|"); if (seen.has(k)) return false; seen.add(k); return true; }), missing };
}

/** 고른 상품을 목록에 넣는다. 같은 분야를 맡는 다른 상품은 자동으로 빠진다 */
export function replaceInSelection(current: string[], next: PlanCandidate, candidates: PlanCandidate[]): string[] {
  const bySlug = new Map(candidates.map((c) => [c.slug, c]));
  return [...current.filter((s) => !bySlug.get(s)?.covers.some((x) => next.covers.includes(x))), next.slug];
}

/** 예산 대비 안내 문구 */
export function budgetNote(total: number, budget: number | null): { text: string; over: boolean } | null {
  if (budget === null) return null;
  const left = budget - total;
  const won = `${Math.abs(left).toLocaleString("ko-KR")}원`;
  if (left === 0) return { text: "예산과 같아요", over: false };
  return left > 0 ? { text: `예산에서 ${won} 남아요`, over: false } : { text: `예산보다 ${won} 많아요`, over: true };
}

export function selectionTotal(selection: { slug: string; options: string[] }[], candidates: PlanCandidate[]): number {
  const bySlug = new Map(candidates.map((c) => [c.slug, c]));
  return selection.reduce((n, s) => {
    const c = bySlug.get(s.slug);
    if (!c) return n;
    return n + c.starting_price + c.options.filter((o) => s.options.includes(o.name)).reduce((m, o) => m + o.extra_price, 0);
  }, 0);
}
