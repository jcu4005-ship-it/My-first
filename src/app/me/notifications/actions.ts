"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function markAllReadAction(): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member) return { status: "error", message: "로그인이 필요합니다." };
  const supabase = await createSupabaseServerClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", member.id).is("read_at", null);
  revalidatePath("/me/notifications");
  return { status: "success", message: "모두 읽음으로 표시했습니다." };
}

/** 모아 보내는 안내 메일 받기·끄기. 예약과 거래에 필요한 메일은 끄지 않는다 */
export async function setGuideMailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentMember())) return { status: "error", message: "로그인이 필요합니다." };
  const on = formValue(formData, "on") === "true";
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_my_guide_mail", { p_on: on });
  if (error) return { status: "error", message: "바꾸지 못했습니다. 잠시 후 다시 시도해 주세요." };
  revalidatePath("/me/notifications");
  return { status: "success", message: on ? "안내 메일을 받습니다." : "안내 메일을 받지 않습니다." };
}
