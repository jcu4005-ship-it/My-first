"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { isValidIsoDay } from "@/lib/products/schedule";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 여러 사업자의 상품을 같은 행사일로 한 번에 요청. 하나라도 조건이 안 맞으면 전체가 만들어지지 않는다(DB가 보장) */
export async function requestPackageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const day = formValue(formData, "day");
  if (!isValidIsoDay(day)) return { status: "error", message: "행사 날짜를 골라 주세요." };
  const slugs = [...new Set(formData.getAll("slugs").map((s) => String(s)))].filter((s) => /^[A-Za-z0-9_-]{1,40}$/.test(s));
  if (slugs.length < 1) return { status: "error", message: "요청할 상품을 하나 이상 골라 주세요." };
  if (slugs.length > 5) return { status: "error", message: "한 번에 최대 5개까지 요청할 수 있어요." };
  const note = formValue(formData, "note");
  if (note.length > 1000) return { status: "error", message: "요청 내용은 1000자까지 적을 수 있어요." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("customer_request_order", { p_items: slugs.map((slug) => ({ slug, options: [] })), p_day: day, p_note: note });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/me/reservations");
  redirect("/me/reservations?ordered=1");
}
