"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { businessCheckSchema, businessRevealSchema, providerReviewSchema, providerStatusSchema, providerVerificationSchema } from "@/lib/validation/provider-application";

const FORBIDDEN: FormState = { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };

/** DB 함수가 돌려준 안내 문구만 보여 주고, 그 외 내부 오류는 일반 문구로 */
function dbMessage(error: { code?: string; message: string }): string {
  if (error.code === "42501" || error.code === "22023" || error.code === "P0002") {
    return error.message.replace(/^forbidden: /, "");
  }
  return "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

const REVIEW_DONE = {
  start_review: "심사를 시작했습니다.",
  request_revision: "수정을 요청했습니다. 지원자에게 알림이 갑니다.",
  approve: "승인했습니다. 공개 메이트 프로필이 만들어졌습니다. 검증 수준은 '사업자 확인'으로 시작합니다.",
  reject: "반려했습니다. 지원자에게 알림이 갑니다.",
} as const;

/** 입점 지원서 심사 — 서버에서 관리자(aal2) 확인 후 DB 관리자 함수 (상태 전환·메모 필수·감사 기록·알림은 DB가 처리) */
export async function reviewProviderApplicationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = providerReviewSchema.safeParse({
    applicationId: formValue(formData, "applicationId"),
    action: formValue(formData, "action"),
    note: formValue(formData, "note"),
  });
  if (!parsed.success) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_review_provider_application", {
    p_id: parsed.data.applicationId,
    p_action: parsed.data.action,
    p_note: parsed.data.note,
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/providers");
  revalidatePath(`/admin/providers/${parsed.data.applicationId}`);
  return { status: "success", message: REVIEW_DONE[parsed.data.action] };
}

/** 승인된 메이트의 활동 중지·재개 (사유 필수, 감사 기록) */
export async function setProviderActiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = providerStatusSchema.safeParse({
    userId: formValue(formData, "userId"),
    active: formValue(formData, "active"),
    reason: formValue(formData, "note"),
  });
  if (!parsed.success) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_provider_active", {
    p_user_id: parsed.data.userId,
    p_active: parsed.data.active === "true",
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/providers");
  return { status: "success", message: parsed.data.active === "true" ? "활동을 다시 시작했습니다." : "활동을 중지했습니다. 공개 화면에서 사라집니다." };
}

/** 검증 수준 변경 (확인한 내용을 사유로 적음, 감사 기록) */
export async function setProviderVerificationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = providerVerificationSchema.safeParse({
    userId: formValue(formData, "userId"),
    level: formValue(formData, "level"),
    reason: formValue(formData, "note"),
  });
  if (!parsed.success) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_provider_verification", {
    p_user_id: parsed.data.userId,
    p_level: parsed.data.level,
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/providers");
  return { status: "success", message: "검증 수준을 바꿨습니다." };
}

/** 사업자등록증을 보고 적은 내용과 확인 4항목 기록 — 4개를 모두 확인해야 승인할 수 있다 (DB가 다시 확인). 확인 항목과 메모는 이력에 남는다 */
export async function recordBusinessCheckAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = businessCheckSchema.safeParse({
    ...Object.fromEntries(["applicationId", "businessType", "legalName", "representativeName", "businessAddress"].map((k) => [k, formValue(formData, k)])),
    numberMatches: formData.get("numberMatches") === "on" ? "on" : "",
    nameMatches: formData.get("nameMatches") === "on" ? "on" : "",
    documentOk: formData.get("documentOk") === "on" ? "on" : "",
    statusOk: formData.get("statusOk") === "on" ? "on" : "",
    note: formValue(formData, "note"),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message };
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_check_business", {
    p_id: v.applicationId,
    p_type: v.businessType,
    p_legal_name: v.legalName,
    p_representative: v.representativeName,
    p_address: v.businessAddress,
    p_number_matches: v.numberMatches === "on",
    p_name_matches: v.nameMatches === "on",
    p_document_ok: v.documentOk === "on",
    p_status_ok: v.statusOk === "on",
    p_note: v.note,
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath(`/admin/providers/${v.applicationId}`);
  const all = v.numberMatches === "on" && v.nameMatches === "on" && v.documentOk === "on" && v.statusOk === "on";
  return { status: "success", message: all ? "4개 항목을 모두 확인했습니다. 이제 승인할 수 있습니다." : "확인 결과를 저장했습니다. 모두 확인되기 전에는 승인할 수 없습니다." };
}

/** 사업자등록번호 원문 보기 (사유 필수, 열람 기록이 남는다). 화면에만 잠깐 보여 주고 저장하지 않는다 */
export async function revealBusinessNumberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const parsed = businessRevealSchema.safeParse({ applicationId: formValue(formData, "applicationId"), reason: formValue(formData, "note") });
  if (!parsed.success) return { status: "error", message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_reveal_business_number", { p_id: parsed.data.applicationId, p_reason: parsed.data.reason });
  if (error) return { status: "error", message: dbMessage(error) };
  return { status: "success", message: `사업자등록번호: ${String(data)} (열람 기록이 남았습니다. 이 화면을 닫으면 다시 가려집니다.)` };
}

/** 메이트의 직군·활동 행사 고치기. 유효성·감사 기록·메이트 알림은 DB 함수가 처리 */
export async function setProviderCategoriesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return FORBIDDEN;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_provider_categories", {
    p_user: formValue(formData, "userId"), p_services: formData.getAll("services").map(String), p_events: formData.getAll("events").map(String),
  });
  if (error) return { status: "error", message: dbMessage(error) };
  revalidatePath("/admin/providers", "layout");
  return { status: "success", message: "직군과 활동 행사를 저장했습니다." };
}
