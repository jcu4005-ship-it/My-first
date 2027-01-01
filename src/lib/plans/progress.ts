import type { MyReservation, ReservationStatus } from "@/lib/products/reservations";

/** 저장한 구성과 예약을 잇는다. 구성을 저장한 뒤 그 상품으로 신청한 가장 최근 예약을 쓴다 */
export type PlanStep = { slug: string; status: ReservationStatus | null; reservationId: string | null };
type Plan = { created_at: string; items: { slug: string }[] };
type Res = Pick<MyReservation, "id" | "product_slug" | "status" | "requested_at">;

export function planSteps(plan: Plan, reservations: Res[]): PlanStep[] {
  return plan.items.map(({ slug }) => {
    const r = reservations.filter((x) => x.product_slug === slug && Date.parse(x.requested_at) >= Date.parse(plan.created_at)).sort((a, b) => b.requested_at.localeCompare(a.requested_at))[0];
    return { slug, status: r?.status ?? null, reservationId: r?.id ?? null };
  });
}

/** 지금 어디까지 왔는지 한 문장 */
export function planSummary(steps: PlanStep[]): string {
  const n = (s: PlanStep["status"]) => steps.filter((x) => x.status === s).length;
  const gone = n("declined") + n("cancelled");
  if (steps.length === 0 || steps.every((s) => s.status === null)) return "";
  if (n("accepted") === steps.length) return `${steps.length}건 모두 확정됐습니다`;
  return [`${steps.length}건 가운데 ${n("accepted")}건 확정`, n("awaiting_payment") > 0 && `결제 대기 ${n("awaiting_payment")}건`, n("requested") > 0 && `응답 대기 ${n("requested")}건`, gone > 0 && `거절·취소 ${gone}건`].filter(Boolean).join(", ");
}
