import type { ProviderReservation, ProviderReview, ReservationPayment } from "./reservations";

/** 메이트의 성과. 실제 예약·금액·후기만 센다. 조회 수와 들어온 경로는 모으지 않으므로 여기에 없다 */
export type Score = { requests: number; waiting: number; confirmed: number; declined: number; /** 답변 없이 기한이 지나 마감된 요청 */ expired: number; cancelled: number; /** 확정 예약의 등록·합의 금액 합계 (입금액이 아님) */ amount: number; /** 받은 요청 가운데 확정된 비율. 답을 기다리는 것만 있으면 null */ rate: number | null; /** 답하기까지 걸린 시간의 가운뎃값 (시간) */ replyHours: number | null; reviews: number; avg: number | null };
type Res = Pick<ProviderReservation, "id" | "product_id" | "status" | "requested_at" | "responded_at" | "event_day" | "is_past" | "expired_at">;

export function score(rows: Res[], payments: Map<string, Pick<ReservationPayment, "amount">>, reviews: Pick<ProviderReview, "rating">[]): Score {
  const n = (s: string) => rows.filter((r) => r.status === s).length;
  const confirmed = rows.filter((r) => r.status === "accepted");
  const expired = rows.filter((r) => r.expired_at).length;
  const settled = rows.filter((r) => r.status !== "requested" && r.status !== "awaiting_payment").length;
  const hours = rows.filter((r) => (r.status === "accepted" || r.status === "declined") && r.responded_at && !r.expired_at).map((r) => (Date.parse(r.responded_at!) - Date.parse(r.requested_at)) / 3_600_000).filter((h) => h >= 0).sort((a, b) => a - b);
  const mid = Math.floor(hours.length / 2);
  return {
    requests: rows.length, waiting: rows.filter((r) => (r.status === "requested" && !r.is_past) || r.status === "awaiting_payment").length, confirmed: confirmed.length, declined: n("declined") - expired, expired, cancelled: n("cancelled"),
    amount: confirmed.reduce((sum, r) => sum + (payments.get(r.id)?.amount ?? 0), 0),
    rate: settled === 0 ? null : Math.round((confirmed.length / settled) * 100),
    replyHours: hours.length === 0 ? null : hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2,
    reviews: reviews.length, avg: reviews.length === 0 ? null : Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10,
  };
}

/** 행사가 있는 달마다 확정 건수와 금액. 확정이 없는 달은 건너뛰지 않고 0으로 채운다 (앞뒤 끝은 확정이 있는 달) */
export function byMonth(rows: Res[], payments: Map<string, Pick<ReservationPayment, "amount">>, max = 12): { month: string; count: number; amount: number }[] {
  const sum = new Map<string, { count: number; amount: number }>();
  for (const r of rows) {
    if (r.status !== "accepted") continue;
    const m = r.event_day.slice(0, 7), had = sum.get(m) ?? { count: 0, amount: 0 };
    sum.set(m, { count: had.count + 1, amount: had.amount + (payments.get(r.id)?.amount ?? 0) });
  }
  const keys = [...sum.keys()].sort();
  const out: { month: string; count: number; amount: number }[] = [];
  for (let m = keys[0]; m && m <= keys[keys.length - 1]; ) {
    out.push({ month: m, ...(sum.get(m) ?? { count: 0, amount: 0 }) });
    const [y, k] = m.split("-").map(Number);
    m = k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, "0")}`;
  }
  return out.slice(-max);
}

export const replyText = (h: number) => (h < 1 ? "1시간 안" : h < 48 ? `약 ${Math.round(h)}시간` : `약 ${Math.round(h / 24)}일`);

export type Tip = { key: string; title: string; why: string; href: string; cta: string };
type TipProduct = { product_id: string; title: string; is_public: boolean; /** 오늘부터 열려 있는 날짜 수 */ openDays: number };
/** 거절이 이만큼은 모여야 말한다. 한두 건으로 판단하지 않는다 */
const ENOUGH = 3;

/** 기록에서 바로 알 수 있는 다음 할 일. 추측한 수치나 "몇 % 늘어난다" 같은 말은 쓰지 않는다. 급한 것부터 */
export function nextSteps(products: TipProduct[], rows: Res[], unanswered: number): Tip[] {
  const out: Tip[] = [], live = products.filter((p) => p.is_public);
  for (const p of live) if (p.openDays === 0) out.push({ key: `closed-${p.product_id}`, title: "예약 받을 날짜를 열어 주세요", why: `${p.title}: 열린 날짜가 없어 고객이 신청할 수 없습니다.`, href: `/provider/products/${p.product_id}/schedule`, cta: "날짜 열기" });
  if (unanswered > 0) out.push({ key: "reviews", title: `답글을 기다리는 후기 ${unanswered}개`, why: "답글은 상품 화면의 후기 아래에 함께 보입니다.", href: "/provider/reviews", cta: "후기에 답하기" });
  const missed = rows.filter((r) => r.expired_at || (r.status === "requested" && r.is_past)).length;
  if (missed > 0) out.push({ key: "missed", title: `답하지 못한 요청 ${missed}건`, why: "받을 수 없는 날은 일정에서 미리 닫아 두세요.", href: "/provider/schedule", cta: "일정 확인하기" });
  for (const p of live) {
    const mine = rows.filter((r) => r.product_id === p.product_id), no = mine.filter((r) => r.status === "declined" && !r.expired_at).length, yes = mine.filter((r) => r.status === "accepted").length;
    if (no >= ENOUGH && no > yes) out.push({ key: `declined-${p.product_id}`, title: "거절한 요청이 확정보다 많습니다", why: `${p.title}: 거절 ${no}건, 확정 ${yes}건입니다. 지역, 가격, 열린 날짜가 실제와 맞는지 보세요.`, href: `/provider/products/${p.product_id}`, cta: "상품 확인하기" });
    if (mine.length === 0 && p.openDays > 0) out.push({ key: `quiet-${p.product_id}`, title: "아직 요청이 없는 상품", why: `${p.title}: 첫 사진과 한 줄 소개가 목록에서 먼저 보입니다.`, href: `/provider/products/${p.product_id}`, cta: "상품 확인하기" });
  }
  return out;
}
