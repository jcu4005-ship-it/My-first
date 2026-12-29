import "server-only";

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
  status: "requested" | "accepted" | "declined" | "cancelled";
  customer_nickname: string;
  provider_name: string;
  requested_at: string;
  responded_at: string | null;
  open_disputes: number;
};
export async function listReservationsForAdmin(status?: string): Promise<AdminReservation[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_list_product_reservations", { p_status: status ?? null });
  return (data ?? []) as AdminReservation[];
}

export async function listQuotesForAdmin(): Promise<Map<string, { amount: number; status: string }>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("admin_list_reservation_quotes");
  return new Map(((data ?? []) as { reservation_id: string; amount: number; status: string }[]).map((q) => [q.reservation_id, { amount: q.amount, status: q.status }]));
}
