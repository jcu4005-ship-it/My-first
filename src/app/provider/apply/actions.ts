"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { notifyFounderNewApplication } from "@/lib/notify/founder";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { PROVIDER_KEYS, providerDraftSchema, providerStepOf, providerSubmitSchema } from "@/lib/validation/provider-application";

/** 메이트 입점 지원서: intent=save(임시 저장) | next(저장하고 지금 단계 확인) | submit(제출). 상태 변경·필수 검사는 DB 함수가 다시 확인 */
export async function providerApplicationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const intent = formValue(formData, "intent") === "submit" ? "submit" : "save";
  const values = Object.fromEntries(PROVIDER_KEYS.map((k) => [k, k === "consent" ? (formData.get(k) === "on" ? "on" : "") : formValue(formData, k)]));
  const parsed = (intent === "submit" ? providerSubmitSchema : providerDraftSchema).safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: intent === "submit" ? "제출 전에 표시된 항목을 확인해 주세요." : "입력 내용을 확인해 주세요.", fieldErrors: fieldErrors(parsed.error), values };
  }
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("save_mate_application", {
    p_category: v.category,
    p_display_name: v.displayName,
    p_bio: v.bio,
    p_regions: v.regions,
    p_works: v.works,
    p_number: v.businessNumber,
    p_document_path: v.documentPath,
    p_consent: v.consent === "on",
    p_legal_name: v.legalName,
    p_representative: v.representativeName,
    p_address: v.businessAddress,
    p_product_title: v.productTitle,
    p_product_price: v.productPrice === "" ? null : Number(v.productPrice),
    p_product_policy: v.productPolicy,
  });
  if (error) return { status: "error", message: rpcErrorMessage(error), values };
  if (intent === "submit") {
    const { error: submitError } = await supabase.rpc("submit_provider_application");
    if (submitError) return { status: "error", message: rpcErrorMessage(submitError), values };
    await notifyFounderNewApplication("provider");
  }
  revalidatePath("/provider/apply");
  revalidatePath("/provider");
  if (formValue(formData, "intent") === "next") { // 적은 것은 저장하고, 지금 단계에 빠진 칸이 있으면 넘어가지 않는다 (받은함 8차 M1)
    const now = Number(formValue(formData, "step")) || 1;
    const all = providerSubmitSchema.safeParse(values);
    const missing = all.success ? [] : Object.entries(fieldErrors(all.error)).filter(([k]) => providerStepOf(k) <= now);
    if (missing.length > 0) return { status: "error", message: "적은 내용은 저장했습니다. 표시된 칸을 채우면 다음으로 넘어갑니다.", fieldErrors: Object.fromEntries(missing), values: { ...values, saved: "1" } };
  }
  return {
    status: "success",
    message: intent === "submit" ? "지원서를 제출했습니다. 심사가 끝나면 바로 알림으로 알려 드리겠습니다." : "임시 저장했습니다. 언제든 이어서 쓸 수 있습니다.",
    values,
  };
}
