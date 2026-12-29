"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 분야 추가·수정·숨김 (감사 기록은 DB가 남긴다) */
export async function saveCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const order = Number(formValue(formData, "sortOrder"));
  if (!Number.isInteger(order)) return { status: "error", message: "보이는 순서를 숫자로 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_save_category", {
    p_slug: formValue(formData, "slug").trim(), p_name: formValue(formData, "name"), p_description: formValue(formData, "description"), p_sort_order: order, p_is_active: formValue(formData, "active") === "1",
  });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/admin/categories");
  return { status: "success", message: "저장했어요." };
}
