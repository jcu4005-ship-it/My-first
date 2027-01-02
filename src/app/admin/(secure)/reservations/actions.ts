"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 확정 예약 운영 취소 (사유 필수, 양쪽 알림·감사 기록은 DB가 처리). 환불·정산은 하지 않는다 */
export async function adminCancelAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const id = formValue(formData, "id");
  const reason = formValue(formData, "reason").trim();
  if (!UUID.test(id)) return { status: "error", message: "잘못된 요청입니다." };
  if (reason.length < 5) return { status: "error", message: "취소 사유를 5자 이상 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_cancel_reservation", { p_reservation_id: id, p_reason: reason });
  if (error) {
    const ok = error.code === "42501" || error.code === "22023" || error.code === "P0002";
    return { status: "error", message: ok ? error.message.replace(/^forbidden: /, "") : "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
  revalidatePath("/admin/reservations");
  revalidatePath("/admin/reservations/[id]", "page");
  return { status: "success", message: "예약을 취소했습니다. 고객과 메이트에게 알렸습니다." };
}
