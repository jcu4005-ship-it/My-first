"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 받은 후기에 답글 달기 (본인 후기만, 2~500자, 숨김 후기 불가 — DB가 확인) */
export async function replyReviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const reply = formValue(formData, "reply").trim();
  if (!UUID.test(id)) return { status: "error", message: "후기를 찾을 수 없습니다." };
  if (reply.length < 2) return { status: "error", message: "답글은 2자 이상 적어 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_reply_product_review", { p_review_id: id, p_reply: reply });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/reviews");
  return { status: "success", message: "답글을 등록했습니다." };
}
