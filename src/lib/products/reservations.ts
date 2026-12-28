import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ReservationStatus = "requested" | "accepted" | "declined" | "cancelled";
export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  requested: "응답 대기",
  accepted: "예약 확정",
  declined: "거절됨",
  cancelled: "취소됨",
};
export type ReservationOption = { name: string; extra_price: number };

export type MyReservation = {
  id: string;
  product_slug: string;
  product_title: string;
  provider_name: string;
  event_day: string;
  status: ReservationStatus;
  selected_options: ReservationOption[];
  starting_price: number | null;
  customer_note: string;
  provider_note: string;
  requested_at: string;
  responded_at: string | null;
};

export type ProviderReservation = {
  id: string;
  product_id: string;
  product_title: string;
  customer_nickname: string;
  event_day: string;
  status: ReservationStatus;
  selected_options: ReservationOption[];
  starting_price: number | null;
  customer_note: string;
  provider_note: string;
  requested_at: string;
  responded_at: string | null;
  is_past: boolean;
};

export async function getMyReservations(): Promise<MyReservation[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_reservations");
  if (error) throw new Error(`예약 내역 조회 실패: ${error.message}`);
  return (data ?? []) as MyReservation[];
}

export async function getProviderReservations(status?: ReservationStatus): Promise<ProviderReservation[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provider_reservations", { p_status: status ?? null });
  if (error) throw new Error(`받은 예약 요청 조회 실패: ${error.message}`);
  return (data ?? []) as ProviderReservation[];
}

export type OrderStatus = "pending" | "confirmed" | "partial" | "closed";
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "응답 대기",
  confirmed: "모두 확정",
  partial: "일부 확정",
  closed: "모두 거절·취소",
};
export type MyOrder = {
  order_id: string;
  event_day: string;
  note: string;
  created_at: string;
  status: OrderStatus;
  items: {
    reservation_id: string;
    product_slug: string;
    product_title: string;
    provider_name: string;
    status: ReservationStatus;
    provider_note: string;
    starting_price: number | null;
    options: ReservationOption[];
  }[];
};

export async function getMyOrders(): Promise<MyOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_orders");
  if (error) throw new Error(`주문 내역 조회 실패: ${error.message}`);
  return (data ?? []) as MyOrder[];
}
