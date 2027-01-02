"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 중개 수수료율 변경(0~30%, 사유 필수, 감사 기록). 이후 금액이 합의되는 예약에만 적용된다 */
export async function setFeeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const raw = formValue(formData, "percent").trim();
  const percent = raw === "" ? null : Number(raw);
  const reason = formValue(formData, "reason").trim();
  if (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 30)) return { status: "error", message: "수수료는 0~30% 사이로 입력해 주세요." };
  if (reason.length < 2) return { status: "error", message: "변경 사유를 입력해 주세요." };
  const bps = percent === null ? null : Math.round(percent * 100);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_platform_fee_bps", { p_fee_bps: bps, p_reason: reason });
  if (error) {
    const ok = error.code === "42501" || error.code === "22023";
    return { status: "error", message: ok ? error.message.replace(/^forbidden: /, "") : "저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
  revalidatePath("/admin/payments");
  return { status: "success", message: bps === null ? "수수료를 미정으로 두었습니다." : "수수료율을 바꿨습니다. 이후 금액이 합의되는 예약부터 적용됩니다." };
}

/** 테스트 결제의 환불 처리 기록. 실제 돈은 움직이지 않는다 */
export async function recordTestRefundAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const id = formValue(formData, "id");
  const amount = Number(formValue(formData, "amount").replace(/[^0-9]/g, "") || "NaN");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: "error", message: "잘못된 요청입니다." };
  if (!Number.isInteger(amount)) return { status: "error", message: "환불 금액을 숫자로 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_record_test_refund", { p_payment_id: id, p_amount: amount, p_reason: formValue(formData, "reason") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/admin/payments");
  return { status: "success", message: "환불 처리를 기록했습니다. 고객에게 알렸습니다." };
}
