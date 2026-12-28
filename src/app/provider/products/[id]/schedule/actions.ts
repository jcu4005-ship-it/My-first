"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { MAX_DAYS_PER_CHANGE, kstToday, pickValidDays } from "@/lib/products/schedule";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DONE = { open: "예약 받을 수 있는 날로 표시했어요.", closed: "예약 받지 않는 날로 표시했어요.", clear: "표시를 지웠어요." } as const;

/** 선택한 날짜를 열기·닫기·표시 지우기. 본인 상품·날짜 범위·개수는 DB 함수가 다시 확인 */
export async function setProductDaysAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const productId = formValue(formData, "productId");
  if (!UUID.test(productId)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  const raw = formValue(formData, "state");
  const state = raw === "open" || raw === "closed" || raw === "clear" ? raw : null;
  if (!state) return { status: "error", message: "열기·닫기·지우기 중 하나를 눌러 주세요." };

  const days = pickValidDays(formData.getAll("days").map(String), kstToday());
  if (days.length === 0) return { status: "error", message: "날짜를 하나 이상 골라 주세요. (오늘부터 1년 안의 날짜만 가능해요)" };
  if (days.length > MAX_DAYS_PER_CHANGE) return { status: "error", message: `한 번에 최대 ${MAX_DAYS_PER_CHANGE}일까지 바꿀 수 있어요.` };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_set_product_days", { p_product_id: productId, p_days: days, p_state: state });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath(`/provider/products/${productId}/schedule`);
  return { status: "success", message: `${days.length}일 · ${DONE[state]}` };
}
