"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServiceClient, serviceClientAvailable } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 처리 함수 하나를 부른다. 권한, 글자 수, 횟수 제한은 DB가 확인한다 */
async function call(fn: string, args: Record<string, string>, done: string): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  if ("p_id" in args && !UUID.test(args.p_id)) return { status: "error", message: "문의를 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    const reason = /^contact_(phone|email|messenger|link)$/.exec(error.hint ?? "")?.[1];
    // 무엇이 얼마나 막히는지만 센다 (글과 회원은 남기지 않는다)
    if (reason && serviceClientAvailable()) await createSupabaseServiceClient().rpc("record_inquiry_block", { p_side: fn === "answer_product_inquiry" ? "provider" : "customer", p_reason: reason });
    return { status: "error", message: rpcErrorMessage(error) };
  }
  revalidatePath("/me/inquiries");
  revalidatePath("/provider/inquiries");
  return { status: "success", message: done };
}

export async function askInquiryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const res = await call("ask_product_inquiry", { p_slug: formValue(fd, "product"), p_question: formValue(fd, "question") }, "");
  if (res.status === "error") return res;
  redirect("/me/inquiries?sent=1");
}
export async function closeInquiryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  return call("close_my_inquiry", { p_id: formValue(fd, "id") }, "문의를 취소했습니다.");
}
export async function answerInquiryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  return call("answer_product_inquiry", { p_id: formValue(fd, "id"), p_answer: formValue(fd, "answer") }, "답변을 보냈습니다.");
}
export async function reportInquiryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  return call("report_product_inquiry", { p_id: formValue(fd, "id"), p_reason: formValue(fd, "reason") }, "신고했습니다. 운영팀이 확인합니다.");
}
