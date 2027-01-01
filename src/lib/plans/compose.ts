import { HALL } from "@/config/wedding";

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

export type PlanPick = { slugs: string[]; total: number; /** 예산 안에 드는 구성이 없어 가장 낮은 금액으로 골랐다 */ over: boolean };
/** 직군이 정해지면 한 번만 만들어 두는 조합표. 예산을 밀 때는 여기서 고르기만 해서 바로 반응한다 */
export type PlanTable = { rows: { slugs: string[]; total: number; fit: number }[]; missing: string[] };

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

export function buildPlanTable(candidates: PlanCandidate[], categories: string[]): PlanTable {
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
  return { missing, rows: need.length === 0 ? [] : all.map((items) => ({ slugs: items.map((c) => c.slug), total: sum(items), fit: fit(items) })) };
}

/** 예산 안에서 하나를 고른다: 후기·어울림이 먼저, 같으면 예산에 가까운 쪽. 예산이 없으면 같은 점수 중 낮은 금액 */
export function pickPlan({ rows }: PlanTable, budget: number | null): PlanPick | null {
  if (rows.length === 0) return null;
  let best: PlanTable["rows"][number] | null = null;
  let low = rows[0];
  for (const r of rows) {
    if (r.total < low.total || (r.total === low.total && r.fit > low.fit)) low = r;
    if (budget !== null && r.total > budget) continue;
    if (!best || r.fit > best.fit || (r.fit === best.fit && (budget === null ? r.total < best.total : r.total > best.total))) best = r;
  }
  return { slugs: (best ?? low).slugs, total: (best ?? low).total, over: best === null };
}

/** 고객이 직접 고른 상품(pins)은 그대로 두고, 남은 직군과 남은 예산으로 나머지를 채운다 */
export function splitByPins(candidates: PlanCandidate[], categories: string[], pins: string[]): { pinned: PlanCandidate[]; pool: PlanCandidate[]; need: string[] } {
  const pool = candidates.map((c) => ({ ...c, covers: c.covers.filter((x) => categories.includes(x)) })).filter((c) => c.covers.length > 0);
  const pinned: PlanCandidate[] = [];
  for (const slug of pins) {
    const c = pool.find((x) => x.slug === slug);
    if (c && !pinned.some((p) => p.covers.some((x) => c.covers.includes(x)))) pinned.push(c);
  }
  const held = pinned.flatMap((p) => p.covers);
  return { pinned, need: categories.filter((x) => !held.includes(x)), pool: pool.filter((c) => !c.covers.some((x) => held.includes(x))) };
}

/** 500만원, 1,234,500원 */
export const shortWon = (n: number) => (n % 10_000 === 0 ? `${(n / 10_000).toLocaleString("ko-KR")}만원` : `${n.toLocaleString("ko-KR")}원`);

/** 예산 대비 안내 문구 */
export function budgetNote(total: number, budget: number | null): { text: string; over: boolean } | null {
  if (budget === null) return null;
  const left = budget - total;
  const won = `${Math.abs(left).toLocaleString("ko-KR")}원`;
  if (left === 0) return { text: "예산과 같습니다", over: false };
  return left > 0 ? { text: `예산에서 ${won} 남습니다`, over: false } : { text: `예산보다 ${won} 많습니다`, over: true };
}

export function selectionTotal(selection: { slug: string; options: string[] }[], candidates: PlanCandidate[]): number {
  const bySlug = new Map(candidates.map((c) => [c.slug, c]));
  return selection.reduce((n, s) => {
    const c = bySlug.get(s.slug);
    if (!c) return n;
    return n + c.starting_price + c.options.filter((o) => s.options.includes(o.name)).reduce((m, o) => m + o.extra_price, 0);
  }, 0);
}

/** 남은 예산으로 더 넣을 수 있는 직군. 실제 등록된 상품의 가장 낮은 가격만 쓴다. 웨딩홀(계약금)과 유료 상담은 전체 비용이 아니므로 뺀다 */
export function canAdd(candidates: PlanCandidate[], picked: string[], order: string[], left: number): { category: string; from: number; count: number }[] {
  return order.filter((cat) => !picked.includes(cat) && cat !== HALL).flatMap((category) => {
    const fits = candidates.filter((c) => c.price_type === "fixed" && c.covers.includes(category) && !c.covers.some((x) => picked.includes(x) || x === HALL) && c.starting_price <= left);
    return fits.length === 0 ? [] : [{ category, from: Math.min(...fits.map((c) => c.starting_price)), count: fits.length }];
  });
}

/** 예산을 넘었을 때 한 명만 바꿔 줄일 수 있는 것. 많이 줄어드는 순서 */
export function cheaper(chosen: PlanCandidate[], candidates: PlanCandidate[], picked: string[]): { now: PlanCandidate; to: PlanCandidate; saving: number }[] {
  const job = (c: PlanCandidate) => c.covers.filter((x) => picked.includes(x)).sort().join();
  return chosen.filter((c) => !c.covers.includes(HALL)).flatMap((now) => {
    const to = candidates.filter((o) => o.slug !== now.slug && o.price_type === now.price_type && job(o) === job(now) && o.starting_price < now.starting_price).sort((a, b) => a.starting_price - b.starting_price)[0];
    return to ? [{ now, to, saving: now.starting_price - to.starting_price }] : [];
  }).sort((a, b) => b.saving - a.saving);
}
