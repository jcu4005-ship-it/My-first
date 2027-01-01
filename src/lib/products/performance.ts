import type { ProviderReservation, ProviderReview, ReservationPayment } from "./reservations";

/** 메이트의 성과. 실제 예약·금액·후기만 센다. 조회 수와 들어온 경로는 모으지 않으므로 여기에 없다 */
export type Score = { requests: number; waiting: number; confirmed: number; declined: number; cancelled: number; /** 확정 예약의 등록·합의 금액 합계 (입금액이 아님) */ amount: number; /** 받은 요청 가운데 확정된 비율. 답을 기다리는 것만 있으면 null */ rate: number | null; /** 답하기까지 걸린 시간의 가운뎃값 (시간) */ replyHours: number | null; reviews: number; avg: number | null };
type Res = Pick<ProviderReservation, "id" | "product_id" | "status" | "requested_at" | "responded_at" | "event_day" | "is_past">;

export function score(rows: Res[], payments: Map<string, Pick<ReservationPayment, "amount">>, reviews: Pick<ProviderReview, "rating">[]): Score {
  const n = (s: string) => rows.filter((r) => r.status === s).length;
  const confirmed = rows.filter((r) => r.status === "accepted");
  const settled = rows.filter((r) => r.status !== "requested" && r.status !== "awaiting_payment").length;
  const hours = rows.filter((r) => (r.status === "accepted" || r.status === "declined") && r.responded_at).map((r) => (Date.parse(r.responded_at!) - Date.parse(r.requested_at)) / 3_600_000).filter((h) => h >= 0).sort((a, b) => a - b);
  const mid = Math.floor(hours.length / 2);
  return {
    requests: rows.length, waiting: rows.filter((r) => (r.status === "requested" && !r.is_past) || r.status === "awaiting_payment").length, confirmed: confirmed.length, declined: n("declined"), cancelled: n("cancelled"),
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
