"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 테스트 결제. 금액은 DB가 계산하고, 테스트 결제가 꺼진 환경(운영)에서는 DB가 거부한다. 실제 PG 연동은 없다 */
export async function testPayAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (formValue(formData, "agree") !== "1") return { status: "error", message: "취소·변경 정책에 동의해 주세요." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_test_pay_reservation", { p_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  redirect("/me/reservations?paid=1");
}
