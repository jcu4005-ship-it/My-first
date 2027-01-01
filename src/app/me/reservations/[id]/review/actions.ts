"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 후기 작성: 확정+행사일 지난 본인 예약만, 예약당 1개 (조건은 DB가 확인). 작성 후에는 수정할 수 없다 */
export async function writeReviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const id = formValue(formData, "id");
  const rating = Number(formValue(formData, "rating"));
  const body = formValue(formData, "body").trim();
  if (!UUID.test(id)) return { status: "error", message: "예약을 찾을 수 없습니다." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { status: "error", message: "별점을 골라 주세요." };
  if (body.length < 10) return { status: "error", message: "후기는 10자 이상 적어 주세요." };
  if (body.length > 1000) return { status: "error", message: "후기는 1000자까지 적을 수 있습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_write_product_review", { p_reservation_id: id, p_rating: rating, p_body: body });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  redirect("/me/reservations?reviewed=1");
}
