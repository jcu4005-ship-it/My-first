"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = ["no_show", "quality", "price_change", "communication", "other"];

/** 확정된 예약에 대한 신고 접수 (고객·사업자 모두 가능, 당사자 여부·중복은 DB가 확인). 환불 등 금전 처리는 하지 않는다 */
export async function openDisputeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "reservationId");
  const category = formValue(formData, "category");
  const body = formValue(formData, "body").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (!CATEGORIES.includes(category)) return { status: "error", message: "신고 종류를 골라 주세요." };
  if (body.length < 10) return { status: "error", message: "내용은 10자 이상 적어 주세요." };
  if (body.length > 1000) return { status: "error", message: "내용은 1000자까지 적을 수 있습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("open_reservation_dispute", { p_reservation_id: id, p_category: category, p_body: body });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/disputes");
  redirect("/me/disputes?opened=1");
}

/** 상대방이 접수한 신고에 의견 1회 작성 */
export async function respondDisputeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const statement = formValue(formData, "statement").trim();
  if (!UUID.test(id)) return { status: "error", message: "신고를 찾을 수 없습니다." };
  if (statement.length < 2) return { status: "error", message: "의견은 2자 이상 적어 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("respond_reservation_dispute", { p_dispute_id: id, p_statement: statement });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/disputes");
  return { status: "success", message: "의견을 남겼습니다. 운영팀이 함께 확인합니다." };
}
