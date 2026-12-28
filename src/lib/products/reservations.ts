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
