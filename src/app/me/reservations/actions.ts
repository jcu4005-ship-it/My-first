"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 응답 전 예약 요청 취소 (확정된 예약의 취소는 정책 확정 전까지 지원하지 않음 — DB가 막는다) */
export async function cancelReservationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "예약 요청을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_cancel_reservation", { p_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  return { status: "success", message: "요청을 취소했습니다." };
}

/** 확정된 예약의 취소·날짜 변경 요청 (사업자 승인 필요, 환불은 처리하지 않음) */
export async function requestChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "reservationId");
  const kind = formValue(formData, "kind");
  const day = formValue(formData, "newDay");
  const reason = formValue(formData, "reason").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (kind !== "cancel" && kind !== "reschedule") return { status: "error", message: "요청 종류를 골라 주세요." };
  if (kind === "reschedule" && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { status: "error", message: "변경할 날짜를 골라 주세요." };
  if (reason.length > 500) return { status: "error", message: "사유는 500자까지 적을 수 있어요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_request_reservation_change", {
    p_reservation_id: id, p_kind: kind, p_new_day: kind === "reschedule" ? day : null, p_reason: reason,
  });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  redirect("/me/reservations?changed=1");
}

export async function withdrawChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "요청을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_withdraw_reservation_change", { p_request_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  return { status: "success", message: "요청을 철회했습니다." };
}

/** 메이트가 제안한 최종 금액 수락/거절 */
export async function respondQuoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const action = formValue(formData, "action");
  if (!UUID.test(id) || (action !== "accept" && action !== "reject")) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_respond_quote", { p_quote_id: id, p_action: action });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  return { status: "success", message: action === "accept" ? "금액을 수락했습니다." : "금액을 거절했습니다." };
}
