import "server-only";

import type { EndedBy } from "@/lib/products/reservations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type DisputeCategory = "no_show" | "quality" | "price_change" | "communication" | "other";
export type DisputeStatus = "open" | "in_review" | "resolved" | "dismissed";
export { DISPUTE_CATEGORY_LABEL } from "./dispute-labels";
export const DISPUTE_STATUS_LABEL: Record<DisputeStatus, string> = {
  open: "접수됨",
  in_review: "운영팀 검토 중",
  resolved: "해결",
  dismissed: "기각",
};

export type MyDispute = {
  dispute_id: string;
  product_title: string;
  event_day: string;
  category: DisputeCategory;
  body: string;
  status: DisputeStatus;
  i_opened: boolean;
  counter_statement: string | null;
  admin_note: string | null;
  created_at: string;
  handled_at: string | null;
};
export async function getMyDisputes(): Promise<MyDispute[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_reservation_disputes");
  if (error) throw new Error(`신고 내역 조회 실패: ${error.message}`);
  return (data ?? []) as MyDispute[];
}

/** 메이트나 운영팀이 취소한 확정 예약의 신고 기한 (취소 후 30일). 대상이 아닌 예약은 들어 있지 않다 */
export async function getMyDisputeWindows(): Promise<Map<string, { until: string; is_open: boolean }>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_dispute_windows");
  return new Map(((data ?? []) as { reservation_id: string; until: string; is_open: boolean }[]).map((w) => [w.reservation_id, w]));
}

export type AdminDispute = {
  dispute_id: string;
  product_title: string;
  event_day: string;
  customer_nickname: string;
  provider_name: string;
  opener_role: "customer" | "provider";
  category: DisputeCategory;
  body: string;
  counter_statement: string | null;
  status: DisputeStatus;
  admin_note: string | null;
  created_at: string;
  handled_at: string | null;
};
export async function listDisputesForAdmin(): Promise<AdminDispute[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_list_reservation_disputes", { p_status: null });
  return (data ?? []) as AdminDispute[];
}

export type AdminReservation = {
  reservation_id: string;
  product_title: string;
  event_day: string;
  status: "requested" | "awaiting_payment" | "accepted" | "declined" | "cancelled";
  customer_nickname: string;
  provider_name: string;
  requested_at: string;
  responded_at: string | null;
  open_disputes: number;
  price_agreed?: boolean;
  ended_by?: EndedBy | null;
  end_note?: string | null;
};
export const ACTOR_LABEL: Record<EndedBy, string> = { customer: "고객", provider: "메이트", admin: "운영팀", system: "자동" };
export type StatusStep = { from_status: AdminReservation["status"] | null; to_status: AdminReservation["status"]; event_day: string; price_agreed: boolean; actor: EndedBy; created_at: string };
/** 예약 상태가 바뀐 기록 (이 기능을 반영한 뒤의 것만 있다) */
export async function getStatusHistory(id: string): Promise<StatusStep[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_reservation_history", { p_id: id });
  return (data ?? []) as StatusStep[];
}
export async function listReservationsForAdmin(status?: string): Promise<AdminReservation[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_list_product_reservations", { p_status: status ?? null });
  return (data ?? []) as AdminReservation[];
}

export const RESERVATION_TONE = { requested: "accent", awaiting_payment: "warn", accepted: "ok", declined: "muted", cancelled: "muted" } as const;
/** 한 건 보기. 목록 함수는 최근 200건만 주므로 전체에서 못 찾으면 상태별로 다시 찾는다 */
export async function getReservationForAdmin(id: string): Promise<AdminReservation | null> {
  const find = (rows: AdminReservation[]) => rows.find((r) => r.reservation_id === id) ?? null;
  return find(await listReservationsForAdmin()) ?? find((await Promise.all(["requested", "awaiting_payment", "accepted", "declined", "cancelled"].map((s) => listReservationsForAdmin(s)))).flat());
}

export async function listQuotesForAdmin(): Promise<Map<string, { amount: number; status: string }>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_list_reservation_quotes");
  return new Map(((data ?? []) as { reservation_id: string; amount: number; status: string }[]).map((q) => [q.reservation_id, { amount: q.amount, status: q.status }]));
}

export type ConsistencyIssue = { kind: "accepted_day_missing" | "double_accepted" | "stale_requested"; reservation_id: string; product_title: string; event_day: string };
export const CONSISTENCY_LABEL: Record<ConsistencyIssue["kind"], string> = {
  accepted_day_missing: "확정인데 일정 정보가 없습니다",
  double_accepted: "하루 예약 가능 수보다 확정이 많습니다",
  stale_requested: "행사일이 지났는데 응답 대기입니다",
};
export async function listConsistencyIssues(): Promise<ConsistencyIssue[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_reservation_consistency");
  return (data ?? []) as ConsistencyIssue[];
}
