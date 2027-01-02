"use server";

import { revalidatePath } from "next/cache";

import { displayName } from "@/config/brand";
import { assertValidEnv } from "@/config/env";
import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { emailConfig } from "@/lib/notify/email";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 48시간 답변 기한 켜기·끄기. 새 예약 요청 메일이 도착한 기록이 있는지는 DB가 확인한다 */
export async function setAnswerDeadlineAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자(2단계 인증)만 바꿀 수 있습니다." };
  const on = formValue(formData, "on") === "true";
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_answer_deadline", { p_enabled: on, p_reason: formValue(formData, "reason") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/admin/emails");
  return { status: "success", message: on ? "48시간 답변 기한을 켰습니다." : "48시간 답변 기한을 껐습니다." };
}

/** 이메일 알림 켜기·끄기 (사유 필수, 기록은 DB가 남김). 발송 설정이 없으면 켤 수 없다 */
export async function setEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자(2단계 인증)만 바꿀 수 있습니다." };
  const on = formValue(formData, "on") === "true";
  const env = assertValidEnv(process.env);
  if (on && !(env.NOTIFY_SECRET && emailConfig(env, displayName()))) return { status: "error", message: "메일 발송 서비스가 연결되지 않아 켤 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_email_notifications", { p_enabled: on, p_reason: formValue(formData, "reason") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/admin/emails");
  return { status: "success", message: on ? "이메일 알림을 켰습니다." : "이메일 알림을 껐습니다." };
}
