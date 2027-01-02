"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function handleInquiryReportAction(_prev: FormState, fd: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_handle_inquiry_report", { p_id: formValue(fd, "id"), p_note: formValue(fd, "note") });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/admin/inquiries");
  return { status: "success", message: "확인한 것으로 기록했습니다." };
}
