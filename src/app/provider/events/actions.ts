"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 행사 참여 여부 답변. 예약이 아니며, 가격 제안은 DB가 막는다 */
export async function respondEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: "error", message: "행사를 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_respond_event_invite", { p_id: id, p_response: formValue(formData, "response"), p_note: formValue(formData, "note") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/events");
  return { status: "success", message: "고객에게 알려 드렸습니다. 예약이 확정된 것은 아닙니다." };
}
