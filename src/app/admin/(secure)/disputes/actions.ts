"use server";

import { revalidatePath } from "next/cache";

import { checkAdminForAction } from "@/lib/auth/guards";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DONE = { in_review: "검토 중으로 바꿨습니다.", resolved: "해결로 처리했습니다. 양쪽에 알림이 갑니다.", dismissed: "기각으로 처리했습니다. 양쪽에 알림이 갑니다." } as const;

export type ChatState = { message?: string; total?: number; messages?: { id: number; from: "customer" | "provider"; body: string; at: string }[] };

/** 분쟁이 접수된 예약의 대화 열람. 사유 확인, 권한, 기록은 모두 DB 함수가 한다 (지금은 꺼져 있음) */
export async function openDisputeChatAction(_prev: ChatState, formData: FormData): Promise<ChatState> {
  if (!(await checkAdminForAction())) return { message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { message: "잘못된 요청입니다." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_open_dispute_chat", { p_dispute_id: id, p_reason: formValue(formData, "reason") });
  return error ? { message: rpcErrorMessage(error) } : (data as ChatState);
}

/** 신고 처리: 검토 중 / 해결 / 기각 (메모 필수, 상태 전이·알림·감사 기록은 DB가 처리). 환불·정산은 하지 않는다 */
export async function handleDisputeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await checkAdminForAction())) return { status: "error", message: "관리자 2단계 인증이 필요합니다. 다시 로그인해 주세요." };
  const id = formValue(formData, "id");
  const status = formValue(formData, "status");
  const note = formValue(formData, "note");
  if (!UUID.test(id) || !(status in DONE)) return { status: "error", message: "잘못된 요청입니다." };
  if (note.trim().length < 2) return { status: "error", message: "처리 메모를 2자 이상 입력해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_handle_reservation_dispute", { p_dispute_id: id, p_status: status, p_note: note });
  if (error) {
    const ok = error.code === "42501" || error.code === "22023" || error.code === "P0002";
    return { status: "error", message: ok ? error.message.replace(/^forbidden: /, "") : "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
  revalidatePath("/admin/disputes");
  return { status: "success", message: DONE[status as keyof typeof DONE] };
}
