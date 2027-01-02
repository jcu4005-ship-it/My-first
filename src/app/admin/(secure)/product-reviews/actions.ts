"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 상품 후기 숨김·해제 (사유 필수, 고객 알림·감사 기록은 DB가 처리) */
export async function hideProductReviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const id = formValue(formData, "id");
  const hide = formValue(formData, "hide") === "1";
  const note = formValue(formData, "note");
  if (!UUID.test(id)) return { status: "error", message: "잘못된 요청입니다." };
  if (note.trim().length < 2) return { status: "error", message: "사유를 2자 이상 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_hide_reservation_review", { p_review_id: id, p_hidden: hide, p_reason: note });
  if (error) {
    const ok = error.code === "42501" || error.code === "22023" || error.code === "P0002";
    return { status: "error", message: ok ? error.message.replace(/^forbidden: /, "") : "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
  revalidatePath("/admin/product-reviews");
  return { status: "success", message: hide ? "후기를 숨겼습니다. 작성한 고객에게 알림이 갑니다." : "숨김을 풀었습니다." };
}
