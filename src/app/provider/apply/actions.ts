"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { notifyFounderNewApplication } from "@/lib/notify/founder";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { PROVIDER_KEYS, providerDraftSchema, providerSubmitSchema } from "@/lib/validation/provider-application";

/** 메이트 입점 지원서: intent=save(임시 저장) | submit(제출). 상태 변경·필수 검사는 DB 함수가 다시 확인 */
export async function providerApplicationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const intent = formValue(formData, "intent") === "submit" ? "submit" : "save";
  const values = Object.fromEntries(PROVIDER_KEYS.map((k) => [k, k === "consent" ? (formData.get(k) === "on" ? "on" : "") : k === "services" || k === "events" ? formData.getAll(k).join(",") : formValue(formData, k)]));
  const parsed = (intent === "submit" ? providerSubmitSchema : providerDraftSchema).safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: intent === "submit" ? "제출 전에 표시된 항목을 확인해 주세요." : "입력 내용을 확인해 주세요.", fieldErrors: fieldErrors(parsed.error), values };
  }
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("save_provider_application", {
    p_category: v.category,
    p_display_name: v.displayName,
    p_headline: v.headline,
    p_bio: v.bio,
    p_career: v.career,
    p_regions: v.regions,
    p_style_tags: v.styleTags,
    p_portfolio_url: v.portfolioUrl,
    p_video_url: v.videoUrl,
    p_instagram: v.instagram,
    p_service_intro: v.serviceIntro,
    p_consent: v.consent === "on",
    p_services: v.services,
    p_events: v.events,
  });
  if (error) return { status: "error", message: rpcErrorMessage(error), values };
  const { error: bizError } = await supabase.rpc("save_provider_business", {
    p_type: v.businessType,
    p_number: v.businessNumber,
    p_legal_name: v.legalName,
    p_representative: v.representativeName,
    p_address: v.businessAddress,
    p_region: v.businessRegion,
    p_item: v.businessItem,
    p_document_path: v.documentPath,
  });
  if (bizError) return { status: "error", message: rpcErrorMessage(bizError), values };
  if (intent === "submit") {
    const { error: submitError } = await supabase.rpc("submit_provider_application");
    if (submitError) return { status: "error", message: rpcErrorMessage(submitError), values };
    await notifyFounderNewApplication("provider");
  }
  revalidatePath("/provider/apply");
  revalidatePath("/provider");
  return {
    status: "success",
    message: intent === "submit" ? "지원서를 제출했습니다. 운영팀이 확인한 뒤 결과를 알려 드리겠습니다." : "임시 저장했습니다. 언제든 이어서 쓸 수 있습니다.",
    values,
  };
}
