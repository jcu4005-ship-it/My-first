"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { isValidIsoDay } from "@/lib/products/schedule";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEED_LOGIN: FormState = { status: "error", message: "로그인이 필요합니다." };

function readItems(raw: string): { slug: string; options: string[] }[] | null {
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v) || v.length < 1 || v.length > 5) return null;
    const out = v.map((x) => ({ slug: String(x?.slug ?? ""), options: Array.isArray(x?.options) ? x.options.map(String).slice(0, 10) : [] }));
    return out.every((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x.slug)) ? out : null;
  } catch {
    return null;
  }
}

/** 고른 구성을 저장한다. 상품이 조건에 맞는지·날짜가 열렸는지·옵션이 있는지는 DB가 다시 확인하고, 화면이 보낸 금액은 쓰지 않는다 */
export async function savePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return NEED_LOGIN;
  const items = readItems(formValue(formData, "items"));
  if (!items) return { status: "error", message: "전문가 상품을 하나 이상 골라 주세요." };
  const day = formValue(formData, "day");
  if (!isValidIsoDay(day)) return { status: "error", message: "행사 날짜를 골라 주세요." };
  const budget = Number(formValue(formData, "budget"));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("customer_save_event_plan", {
    p_event_type: formValue(formData, "eventType"),
    p_day: day,
    p_region: formValue(formData, "region"),
    p_categories: formData.getAll("c").map(String),
    p_items: items,
    p_budget: Number.isInteger(budget) && budget > 0 ? budget : null,
    p_venue: formValue(formData, "venue"),
    p_styles: formData.getAll("style").map(String),
    p_note: formValue(formData, "note"),
    p_ask_providers: formValue(formData, "ask") === "1",
  });
  if (error || typeof data !== "string") return { status: "error", message: rpcErrorMessage(error) || "저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  revalidatePath("/me/plans");
  redirect(`/me/plans/${data}?saved=1`);
}

/** 저장한 구성으로 예약한다: 전문가별 예약이 만들어진다. 하나라도 안 되면 아무것도 만들어지지 않는다(DB가 보장) */
export async function bookPlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return NEED_LOGIN;
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "행사 구성을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_book_event_plan", { p_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/plans");
  revalidatePath("/me/reservations");
  redirect("/me/reservations?ordered=1");
}

export async function closePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return NEED_LOGIN;
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "행사 구성을 찾을 수 없습니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_close_event_plan", { p_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/plans");
  redirect("/me/plans");
}
