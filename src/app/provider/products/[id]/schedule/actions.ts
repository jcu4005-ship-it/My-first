"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { MAX_DAYS_PER_CHANGE, kstToday, pickValidDays } from "@/lib/products/schedule";
import { getMyProducts } from "@/lib/products/queries";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DONE = { open: "예약 받을 수 있는 날로 표시했습니다.", closed: "예약 받지 않는 날로 표시했습니다.", clear: "표시를 지웠습니다." } as const;

type Picked = { state: "open" | "closed" | "clear"; days: string[] };
/** 폼에서 고른 상태와 날짜. 잘못됐으면 오류 문구 */
function picked(formData: FormData): Picked | string {
  const raw = formValue(formData, "state");
  const state = raw === "open" || raw === "closed" || raw === "clear" ? raw : null;
  if (!state) return "열기·닫기·지우기 중 하나를 눌러 주세요.";
  const days = pickValidDays(formData.getAll("days").map(String), kstToday());
  if (days.length === 0) return "날짜를 하나 이상 골라 주세요. (오늘부터 1년 안의 날짜만 가능합니다)";
  if (days.length > MAX_DAYS_PER_CHANGE) return `한 번에 최대 ${MAX_DAYS_PER_CHANGE}일까지 바꿀 수 있습니다.`;
  return { state, days };
}

/** 선택한 날짜를 열기·닫기·표시 지우기. 본인 상품·날짜 범위·개수는 DB 함수가 다시 확인 */
export async function setProductDaysAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const productId = formValue(formData, "productId");
  if (!UUID.test(productId)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  const p = picked(formData);
  if (typeof p === "string") return { status: "error", message: p };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_set_product_days", { p_product_id: productId, p_days: p.days, p_state: p.state });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider", "layout");
  return { status: "success", message: `${p.days.length}일 · ${DONE[p.state]}` };
}

/** 내 모든 상품의 날짜를 한 번에 바꾼다 (보관·판매 중지 상품 제외). 상품마다 DB 함수가 따로 확인한다 */
export async function setAllProductDaysAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const p = picked(formData);
  if (typeof p === "string") return { status: "error", message: p };
  const products = (await getMyProducts()).filter((x) => x.status === "active");
  if (products.length === 0) return { status: "error", message: "날짜를 열 수 있는 상품이 아직 없습니다." };
  const supabase = await createSupabaseServerClient();
  const results = await Promise.all(products.map((x) => supabase.rpc("provider_set_product_days", { p_product_id: x.product_id, p_days: p.days, p_state: p.state })));
  revalidatePath("/provider", "layout");
  const failed = results.flatMap((r, i) => (r.error ? [{ title: products[i].published_title || products[i].open_title || "제목 없는 상품", error: r.error }] : []));
  if (failed.length > 0) return { status: "error", message: `상품 ${products.length}개 중 ${failed.length}개를 바꾸지 못했습니다 (${failed.map((f) => f.title).join(", ")}). ${rpcErrorMessage(failed[0].error)}` };
  return { status: "success", message: `상품 ${products.length}개 · ${p.days.length}일 · ${DONE[p.state]}` };
}
