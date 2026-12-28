"use server";

import { revalidatePath } from "next/cache";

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
  return { status: "success", message: "요청을 취소했어요." };
}
