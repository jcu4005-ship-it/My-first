"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { providerReviewSchema, providerStatusSchema, providerVerificationSchema } from "@/lib/validation/provider-application";

const FORBIDDEN: FormState = { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };

/** DB 함수가 돌려준 안내 문구만 보여 주고, 그 외 내부 오류는 일반 문구로 */
function dbMessage(error: { code?: string; message: string }): string {
  if (error.code === "42501" || error.code === "22023" || error.code === "P0002") {
    return error.message.replace(/^forbidden: /, "");
  }
  return "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

const REVIEW_DONE = {
  start_review: "심사를 시작했어요.",
  request_revision: "수정을 요청했어요. 지원자에게 알림이 가요.",
  approve: "승인했어요. 공개 전문가 프로필이 만들어졌어요. 검증 수준은 '단순 입점'으로 시작해요.",
  reject: "반려했어요. 지원자에게 알림이 가요.",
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

/** 승인된 전문가의 활동 중지·재개 (사유 필수, 감사 기록) */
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
  return { status: "success", message: parsed.data.active === "true" ? "활동을 다시 시작했어요." : "활동을 중지했어요. 공개 화면에서 사라져요." };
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
  return { status: "success", message: "검증 수준을 바꿨어요." };
}
