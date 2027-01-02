"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 받은 예약 요청 수락·거절. 본인 요청인지, 날짜가 열려 있는지, 하루 예약 가능 수를 넘지 않는지는 DB가 확인 */
export async function respondReservationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const action = formValue(formData, "action");
  if (!UUID.test(id) || (action !== "accept" && action !== "decline")) return { status: "error", message: "예약 요청을 찾을 수 없습니다." };
  const note = formValue(formData, "note");
  if (note.length > 500) return { status: "error", message: "메모는 500자까지 적을 수 있습니다." };
  const raw = formValue(formData, "amount").replace(/[,\s원]/g, "");
  const amount = raw === "" ? null : Number(raw);
  if (amount === null && formData.has("amount")) return { status: "error", message: "최종 금액을 적어 주세요." };
  if (amount !== null && (!Number.isInteger(amount) || amount < 1000 || amount > 1_000_000_000)) return { status: "error", message: "금액은 1,000원 이상으로 숫자만 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { data: to, error } = await supabase.rpc("provider_respond_reservation", { p_id: id, p_action: action, p_note: note, p_amount: amount, p_reason: action === "decline" ? formValue(formData, "code") || null : null });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reservations");
  revalidatePath("/provider/products");
  return { status: "success", message: to === "awaiting_price" ? "금액을 보냈습니다. 고객이 동의하면 확정됩니다." : to === "awaiting_payment" ? "요청을 수락했습니다. 고객이 기한 안에 결제하면 확정됩니다." : action === "accept" ? "예약을 확정했습니다. 하루 예약 가능 수가 다 차면 그날 남은 요청은 자동으로 거절됩니다." : "요청을 거절했습니다." };
}

/** 고객의 취소·날짜 변경 요청 승인/거절 (날짜 열림/닫힘 처리와 알림은 DB가 한다) */
export async function respondChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const action = formValue(formData, "action");
  const note = formValue(formData, "note").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id) || (action !== "approve" && action !== "reject")) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_respond_reservation_change", { p_request_id: id, p_action: action, p_note: note });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reservations");
  return { status: "success", message: action === "approve" ? "승인했습니다." : "거절했습니다." };
}

/** 고객이 확인하고 있는 금액을 고쳐 보낸다 (예전에 금액 없이 확정한 예약의 제안도 여기로) */
export async function proposeQuoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const amount = Number(formValue(formData, "amount").replaceAll(",", ""));
  const note = formValue(formData, "note").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (!Number.isInteger(amount) || amount < 1000 || amount > 1_000_000_000) return { status: "error", message: "금액은 1,000원 이상으로 숫자만 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_propose_quote", { p_reservation_id: id, p_amount: amount, p_note: note });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reservations");
  return { status: "success", message: "금액을 보냈습니다. 고객이 답하면 알려 드립니다." };
}

export async function withdrawQuoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "제안을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_withdraw_quote", { p_quote_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reservations");
  return { status: "success", message: "제안을 철회했습니다." };
}

/** 확정 예약을 메이트가 직접 취소 (사유 필수, 고객·운영팀 알림은 DB가 처리). 환불은 처리하지 않는다 */
export async function cancelByProviderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const reason = formValue(formData, "reason").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (reason.length < 5) return { status: "error", message: "취소 사유를 5자 이상 적어 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_cancel_reservation", { p_reservation_id: id, p_reason: reason });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reservations");
  return { status: "success", message: "예약을 취소했습니다. 고객에게 알림이 갑니다." };
}
