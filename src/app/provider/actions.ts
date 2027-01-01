"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { MAX_DAILY_CAPACITY } from "@/lib/products/schedule";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 하루 예약 가능 수 바꾸기. 범위·본인 확인은 DB 함수가 다시 한다 */
export async function setBookingCapacityAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const raw = formValue(formData, "capacity").trim();
  const capacity = Number(raw);
  if (!/^\d+$/.test(raw) || capacity < 1 || capacity > MAX_DAILY_CAPACITY) return { status: "error", message: `1부터 ${MAX_DAILY_CAPACITY}까지의 숫자로 적어 주세요.` };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_set_booking_capacity", { p_capacity: capacity });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider", "layout");
  return { status: "success", message: `이제 하루 ${capacity}건까지 확정할 수 있습니다.` };
}

/** 활동할 행사 바꾸기. 고를 수 있는 행사인지는 DB 함수가 확인한다 */
export async function setEventTypesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provider_set_event_types", { p_events: formData.getAll("events").map(String) });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider", "layout");
  return { status: "success", message: `활동할 행사 ${data}개를 저장했습니다.` };
}
