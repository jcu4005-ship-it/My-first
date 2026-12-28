"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 받은 예약 요청 수락·거절. 본인 요청인지, 날짜가 열려 있는지, 같은 날 중복 확정은 DB가 확인 */
export async function respondReservationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const action = formValue(formData, "action");
  if (!UUID.test(id) || (action !== "accept" && action !== "decline")) return { status: "error", message: "예약 요청을 찾을 수 없습니다." };
  const note = formValue(formData, "note");
  if (note.length > 500) return { status: "error", message: "메모는 500자까지 적을 수 있어요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_respond_reservation", { p_id: id, p_action: action, p_note: note });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reservations");
  revalidatePath("/provider/products");
  return { status: "success", message: action === "accept" ? "예약을 확정했어요. 같은 날 다른 요청은 자동으로 거절돼요." : "요청을 거절했어요." };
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
  return { status: "success", message: action === "approve" ? "승인했어요." : "거절했어요." };
}
