import { BUSINESS_REGIONS } from "@/lib/business/business-number";

/** 답변 없이 기한이 지나 자동으로 마감된 요청인지 (메이트가 거절한 것과 구분한다) */
export const isExpired = (r: { expired_at?: string | null }) => Boolean(r.expired_at);

/** 답변 기한이 아직 남았는지. 지났지만 정리 작업(5분마다)이 돌기 전이면 false */
export const canAnswer = (r: { answer_due_at?: string | null }, now: number) => !r.answer_due_at || Date.parse(r.answer_due_at) > now;

/** 비슷한 메이트를 찾을 지역. 전국 상품이면 지역으로 거르지 않는다 */
export const similarRegions = (regions: readonly string[] | null | undefined): string[] =>
  !regions || regions.includes("전국") ? [] : regions.filter((r) => (BUSINESS_REGIONS as readonly string[]).includes(r)).slice(0, 3);

/** 같은 날짜와 지역의 같은 직군 목록. 지역이 여럿이면 하나로 좁히지 않는다 */
export function similarHref(r: { event_type_slug?: string | null; category_slug: string; event_day: string; regions?: string[] | null }): string {
  const regions = similarRegions(r.regions);
  const q = [["event", r.event_type_slug ?? ""], ["category", r.category_slug], ["day", r.event_day], ["region", regions.length === 1 ? regions[0] : ""]].filter(([, v]) => v);
  return `/providers?${new URLSearchParams(q)}`;
}

type Row = { id: string; status: string; event_day: string; category_slug?: string; expired_at?: string | null; responded_at?: string | null; ended_by?: string | null };
/** 메이트 쪽 사정으로 끝난 예약: 답이 없었거나, 확정한 뒤 메이트가 취소했거나, 운영팀이 취소한 것 */
const lostByMate = (r: Row) => isExpired(r) || (r.status === "cancelled" && (r.ended_by === "provider" || r.ended_by === "admin"));
/** 위에 크게 알릴 예약: 행사가 남았고, 그날 같은 직군을 아직 다시 잡지 않은 것. 최근 것부터 두 건 */
export function missedRequests<T extends Row>(rows: T[], today: string): T[] {
  const live = (r: T) => r.status === "requested" || r.status === "awaiting_payment" || r.status === "accepted";
  const key = (r: T) => `${r.category_slug}|${r.event_day}`;
  const ended = (r: T) => r.expired_at ?? r.responded_at ?? "";
  const covered = new Set(rows.filter(live).map(key));
  const out = new Map<string, T>();
  for (const r of rows.filter((x) => lostByMate(x) && x.event_day >= today && !covered.has(key(x))).sort((a, b) => ended(b).localeCompare(ended(a)))) if (!out.has(key(r))) out.set(key(r), r);
  return [...out.values()].slice(0, 2);
}
