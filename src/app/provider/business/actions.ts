"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { BUSINESS_KEYS, providerBusinessChangeSchema } from "@/lib/validation/provider-application";

/** 사업자 정보 변경 신청: 심사가 끝날 때까지 새 판매는 멈추고, 이미 확정된 예약은 그대로 유지됩니다 (DB가 처리) */
export async function providerBusinessChangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const values = Object.fromEntries(BUSINESS_KEYS.map((k) => [k, formValue(formData, k)]));
  const parsed = providerBusinessChangeSchema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "표시된 항목을 확인해 주세요.", fieldErrors: fieldErrors(parsed.error), values };
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("submit_provider_business_change", {
    p_type: v.businessType,
    p_number: v.businessNumber,
    p_legal_name: v.legalName,
    p_representative: v.representativeName,
    p_address: v.businessAddress,
    p_region: v.businessRegion,
    p_item: v.businessItem,
    p_document_path: v.documentPath,
  });
  if (error) return { status: "error", message: rpcErrorMessage(error), values };
  revalidatePath("/provider");
  revalidatePath("/provider/business");
  return { status: "success", message: "변경을 신청했습니다. 운영팀이 확인하는 동안 새 판매는 잠시 멈춥니다. 이미 확정된 예약은 그대로입니다.", values };
}
