"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 확정된 예약에서 내 연락처를 남긴다 (고객·사업자 공용, 상대방은 확정 예약에서만 볼 수 있다) */
export async function setContactAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_reservation_contact", { p_reservation_id: id, p_contact: formValue(formData, "contact") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  revalidatePath("/provider/reservations");
  return { status: "success", message: "연락처를 남겼습니다. 상대방에게 알렸습니다." };
}
