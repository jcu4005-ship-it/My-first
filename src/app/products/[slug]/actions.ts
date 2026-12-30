"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { isValidIsoDay } from "@/lib/products/schedule";
import { testPaymentsEnabled } from "@/lib/products/reservations";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 예약 요청: 날짜 1개 + 옵션 + 요청 내용. 열린 날짜·옵션·중복은 DB 함수가 다시 확인. 결제는 없다 */
export async function requestReservationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const slug = formValue(formData, "slug");
  const day = formValue(formData, "day");
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  if (!isValidIsoDay(day)) return { status: "error", message: "예약할 날짜를 골라 주세요." };
  const options = formData.getAll("options").map((o) => String(o)).slice(0, 10);
  const note = formValue(formData, "note");
  if (note.length > 1000) return { status: "error", message: "요청 내용은 1000자까지 적을 수 있어요." };

  const supabase = await createSupabaseServerClient();
  const { data: id, error } = await supabase.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: options, p_note: note });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  // 결제가 켜진 환경이면 결제 확인 화면으로, 꺼져 있으면(운영 기본값) 전문가 수락을 기다리는 방식 그대로
  if (typeof id === "string" && (await testPaymentsEnabled())) redirect(`/me/reservations/${id}/pay`);
  redirect("/me/reservations?requested=1");
}

/** 관심 상품 저장/해제 */
export async function toggleFavoriteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const slug = formValue(formData, "slug");
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("toggle_product_favorite", { p_slug: slug });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath(`/products/${slug}`);
  revalidatePath("/me/favorites");
  return { status: "success", message: data ? "관심 상품에 저장했어요." : "관심 상품에서 뺐어요." };
}
