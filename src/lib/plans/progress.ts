import type { MyReservation, ReservationStatus } from "@/lib/products/reservations";

/** 저장한 구성과 예약을 잇는다. 구성을 저장한 뒤 그 상품으로 신청한 가장 최근 예약을 쓴다 */
export type PlanStep = { slug: string; status: ReservationStatus | null; reservationId: string | null; /** 답변 없이 자동으로 마감됨 */ expired?: boolean; /** 고객이 금액을 확인할 차례 */ price?: boolean; /** 날짜를 옮긴 예약은 구성의 날짜와 다를 수 있다 */ day: string | null };
type Plan = { created_at: string; items: { slug: string }[] };
type Res = Pick<MyReservation, "id" | "product_slug" | "status" | "requested_at" | "event_day" | "expired_at" | "price_agreed">;

export function planSteps(plan: Plan, reservations: Res[]): PlanStep[] {
  return plan.items.map(({ slug }) => {
    const r = reservations.filter((x) => x.product_slug === slug && Date.parse(x.requested_at) >= Date.parse(plan.created_at)).sort((a, b) => b.requested_at.localeCompare(a.requested_at))[0];
    return { slug, status: r?.status ?? null, reservationId: r?.id ?? null, day: r?.event_day ?? null, ...(r?.expired_at && { expired: true }), ...(r && r.status === "awaiting_payment" && r.price_agreed === false && { price: true }) };
  });
}

/** 지금 어디까지 왔는지 한 문장 */
export function planSummary(steps: PlanStep[]): string {
  const n = (s: PlanStep["status"]) => steps.filter((x) => x.status === s).length;
  const asks = steps.filter((x) => x.price).length;
  const gone = n("declined") + n("cancelled");
  if (steps.length === 0 || steps.every((s) => s.status === null)) return "";
  if (n("accepted") === steps.length) return `${steps.length}건 모두 확정됐습니다`;
  return [`${steps.length}건 가운데 ${n("accepted")}건 확정`, asks > 0 && `금액 확인 ${asks}건`, n("awaiting_payment") > asks && `결제 대기 ${n("awaiting_payment") - asks}건`, n("requested") > 0 && `응답 대기 ${n("requested")}건`, gone > 0 && `거절·취소 ${gone}건`].filter(Boolean).join(", ");
}

/**
 * 구성의 금액을 예약 상태로 나눈다. 구성의 가격은 지금 등록된 가격이라 예약한 뒤 바뀔 수 있으므로,
 * 예약이 있으면 DB가 계산한 그 예약의 금액을 쓴다. 거절·취소된 것은 합계에 넣지 않는다.
 */
export function planMoney(items: { slug: string; price: number }[], steps: PlanStep[], amountOf: (reservationId: string) => number | null | undefined) {
  const prices = new Map<string, number>();
  const sum = { confirmed: 0, waiting: 0, gone: 0 };
  for (const i of items) {
    const s = steps.find((x) => x.slug === i.slug);
    const price = Number((s?.reservationId ? amountOf(s.reservationId) : null) ?? i.price);
    prices.set(i.slug, price);
    sum[s?.status === "accepted" ? "confirmed" : s?.status === "declined" || s?.status === "cancelled" ? "gone" : "waiting"] += price;
  }
  return { ...sum, live: sum.confirmed + sum.waiting, prices };
}
