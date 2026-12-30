"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function sendMessageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: "error", message: "대화를 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("send_reservation_message", { p_reservation_id: id, p_body: formValue(formData, "body") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath(`/chat/${id}`);
  return { status: "success", message: "" };
}
