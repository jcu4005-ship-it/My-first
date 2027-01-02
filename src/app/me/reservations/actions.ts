"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { eventInfo } from "@/lib/products/event-info";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 확정 전 예약 요청 취소. 확정된 예약은 취소 화면(cancelConfirmedAction)에서 정책을 보고 취소한다 */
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

/** 확정된 예약을 바로 취소한다. 정책과 예상 환불액은 화면에서 먼저 보여 주고, 두 번째 확인이 있어야 여기로 온다 */
export async function cancelConfirmedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const reason = formValue(formData, "reason").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (formValue(formData, "agree") !== "1") return { status: "error", message: "취소 정책을 확인했는지 표시해 주세요." };
  if (reason.length > 500) return { status: "error", message: "사유는 500자까지 적을 수 있습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_cancel_confirmed_reservation", { p_id: id, p_reason: reason });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  redirect("/me/reservations?cancelled=1");
}

/** 행사 시간과 장소를 고친다. 바뀌면 메이트에게 알림이 간다 */
export async function saveEventInfoAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_set_reservation_info", { p_id: id, ...eventInfo(formData), p_all: formValue(formData, "all") === "1" });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  redirect(`/me/reservations?info=1#r-${id}`);
}

/** 확정된 예약의 날짜 변경 요청 (메이트가 승인해야 바뀐다) */
export async function requestChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "reservationId");
  const day = formValue(formData, "newDay");
  const reason = formValue(formData, "reason").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { status: "error", message: "변경할 날짜를 골라 주세요." };
  if (reason.length > 500) return { status: "error", message: "사유는 500자까지 적을 수 있습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_request_reservation_change", {
    p_reservation_id: id, p_kind: "reschedule", p_new_day: day, p_reason: reason,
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
  return { status: "success", message: action === "accept" ? "금액에 동의했습니다." : "동의하지 않아 예약을 진행하지 않았습니다." };
}
