"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const FORBIDDEN: FormState = { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** DB 함수가 돌려준 안내 문구만 보여 주고, 그 외 내부 오류는 일반 문구로 */
function dbMessage(error: { code?: string; message: string }): string {
  if (error.code === "42501" || error.code === "22023" || error.code === "P0002") return error.message.replace(/^forbidden: /, "");
  return "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

const REVIEW_DONE = {
  approve: "승인했습니다. 메이트에게 알림이 가고, 고객에게 공개됩니다.",
  request_revision: "수정을 요청했습니다. 메이트에게 알림이 갑니다.",
  reject: "반려했습니다. 메이트에게 알림이 갑니다. 이미 공개 중인 상품이 있으면 그대로 유지됩니다.",
} as const;

/** 상품 버전 심사: 승인 / 수정 요청 / 반려 (사유 필수·알림·감사 기록·공개 버전 교체는 DB가 처리) */
export async function reviewProductVersionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const versionId = formValue(formData, "versionId");
  const action = formValue(formData, "action");
  const note = formValue(formData, "note");
  if (!UUID.test(versionId) || !(action in REVIEW_DONE)) return { status: "error", message: "잘못된 요청입니다." };
  if (action !== "approve" && note.trim().length < 2) return { status: "error", message: "사유를 2자 이상 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_review_product_version", { p_version_id: versionId, p_action: action, p_note: note });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${versionId}`);
  return { status: "success", message: REVIEW_DONE[action as keyof typeof REVIEW_DONE] };
}

/** 상품 판매 중지·해제 (사유 필수, 알림·감사 기록) */
export async function setProductSuspensionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const productId = formValue(formData, "productId");
  const versionId = formValue(formData, "versionId");
  const suspend = formValue(formData, "suspend") === "1";
  const note = formValue(formData, "note");
  if (!UUID.test(productId) || !UUID.test(versionId)) return { status: "error", message: "잘못된 요청입니다." };
  if (note.trim().length < 2) return { status: "error", message: "사유를 2자 이상 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_product_suspension", { p_product_id: productId, p_suspend: suspend, p_reason: note });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${versionId}`);
  return { status: "success", message: suspend ? "판매를 중지했습니다. 고객에게 보이지 않습니다." : "판매 중지를 풀었습니다." };
}
