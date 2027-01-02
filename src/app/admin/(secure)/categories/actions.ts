"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 행사에 필요한 직군 저장 */
export async function saveEventServicesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const services = formData.getAll("services").filter((v): v is string => typeof v === "string").slice(0, 300);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_set_event_services", { p_event: formValue(formData, "event"), p_services: services });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/", "layout");
  return { status: "success", message: `이 행사에 직군 ${data}개를 보여 줍니다.` };
}

/** 행사·직군 추가·수정·공개 상태 (삭제는 없다. 확인과 감사 기록은 DB가 한다) */
export async function saveCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const get = (k: string) => formValue(formData, k).trim();
  const order = Number(get("sortOrder"));
  if (get("sortOrder") === "" || !Number.isInteger(order)) return { status: "error", message: "보이는 순서를 숫자로 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_upsert_category", {
    p_kind: get("kind"), p_slug: get("slug"), p_parent: get("parent"), p_name: get("name"), p_name_en: get("nameEn"), p_description: get("description"),
    p_icon: get("icon"), p_image_path: get("imagePath"), p_sort_order: order, p_status: get("status"), p_extra_docs: get("extraDocs"), p_is_new: get("isNew") === "1",
  });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/", "layout");
  return { status: "success", message: "저장했습니다." };
}
