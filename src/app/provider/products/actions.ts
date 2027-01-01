"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { HALL_INFO_KEYS, readHallInfo } from "@/lib/products/hall-info";
import { HALL_ITEMS, readHallTerms } from "@/lib/products/hall-terms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { PRODUCT_KEYS, PRODUCT_LIMITS, productDraftSchema, productSubmitSchema, readOptions, readPhotos } from "@/lib/validation/product";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEED_LOGIN: FormState = { status: "error", message: "로그인이 필요합니다." };

/** 새 상품 만들기: 빈 초안을 만들고 편집 화면으로 이동 (자격은 DB가 확인) */
export async function createProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return NEED_LOGIN;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provider_create_product", { p_category: formValue(formData, "category") || null });
  if (error || typeof data !== "string") return { status: "error", message: rpcErrorMessage(error) || "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  revalidatePath("/provider/products");
  redirect(`/provider/products/${data}`);
}

/** 상품 내용 저장·심사 요청: intent=save | submit. 필수 조건은 DB 함수가 다시 확인 */
export async function saveProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return NEED_LOGIN;
  const versionId = formValue(formData, "versionId");
  const productId = formValue(formData, "productId");
  if (!UUID.test(versionId) || !UUID.test(productId)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  const intent = formValue(formData, "intent") === "submit" ? "submit" : "save";

  const get = (k: string) => formValue(formData, k);
  const values: Record<string, string> = Object.fromEntries(PRODUCT_KEYS.map((k) => [k, k === "events" || k === "services" ? formData.getAll(k).join(",") : get(k)]));
  for (let i = 0; i < PRODUCT_LIMITS.options; i++) for (const k of ["optionName", "optionPrice", "optionDescription"]) values[`${k}_${i}`] = get(`${k}_${i}`);
  for (let i = 0; i < PRODUCT_LIMITS.photos; i++) for (const k of ["photoPath", "photoAlt"]) values[`${k}_${i}`] = get(`${k}_${i}`);

  for (const k of HALL_INFO_KEYS) values[k] = get(k);
  for (const [item] of HALL_ITEMS) for (const k of ["hallPolicy", "hallPrice"]) values[`${k}_${item}`] = get(`${k}_${item}`);

  const parsed = (intent === "submit" ? productSubmitSchema : productDraftSchema).safeParse(values);
  const { options, errors: optionErrors } = readOptions(get);
  const hall = get("hall"); // 웨딩홀 직군이 있는 메이트에게만 온다. 1 = 웨딩홀 상품
  const { terms, errors: hallErrors } = hall === "1" ? readHallTerms(get) : { terms: [], errors: {} };
  const { info, errors: infoErrors } = hall === "1" ? readHallInfo(get) : { info: null, errors: {} };
  const photos = readPhotos(get);
  const errs: Record<string, string> = { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...optionErrors, ...hallErrors, ...infoErrors };
  if (intent === "submit" && photos.length < 1) errs.photos = "사진을 1장 이상 올려 주세요.";
  if (Object.keys(errs).length > 0) {
    return {
      status: "error",
      message: intent === "submit" ? "심사 요청 전에 표시된 항목을 확인해 주세요." : "입력 내용을 확인해 주세요.",
      fieldErrors: errs,
      values,
    };
  }
  if (!parsed.success) return { status: "error", message: "입력 내용을 확인해 주세요.", values };

  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("provider_save_product_version", {
    p_version_id: versionId,
    p_title: v.title,
    p_summary: v.summary,
    p_description: v.description,
    p_event_type: null, // 대표 행사는 p_events 에서 DB가 정한다
    p_events: v.events,
    p_services: v.services,
    p_regions: v.regions,
    p_starting_price: v.startingPrice === "" ? null : Number(v.startingPrice),
    p_price_note: v.priceNote,
    p_inclusions: v.inclusions,
    p_cancellation_policy: v.cancellationPolicy,
    p_options: options.map((o) => ({ name: o.name, extra_price: Number(o.extraPrice), description: o.description })),
    p_photos: photos.map((p) => ({ path: p.path, alt: p.alt })),
    p_service_duration: v.serviceDuration,
    p_price_type: v.priceType,
  });
  if (error) return { status: "error", message: rpcErrorMessage(error), values };
  if (hall) {
    const { error: hallError } = await supabase.rpc("provider_save_hall_terms", { p_version_id: versionId, p_terms: terms });
    if (hallError) return { status: "error", message: rpcErrorMessage(hallError), values };
    const { error: infoError } = await supabase.rpc("provider_save_hall_info", { p_version_id: versionId, p_info: info });
    if (infoError) return { status: "error", message: rpcErrorMessage(infoError), values };
  }
  if (intent === "submit") {
    const { error: submitError } = await supabase.rpc("provider_submit_product_version", { p_version_id: versionId });
    if (submitError) return { status: "error", message: rpcErrorMessage(submitError), values };
  }
  revalidatePath("/provider/products");
  revalidatePath(`/provider/products/${productId}`);
  return {
    status: "success",
    message: intent === "submit" ? "심사를 요청했습니다. 운영팀이 확인한 뒤 결과를 알려 드리겠습니다." : "임시 저장했습니다. 언제든 이어서 쓸 수 있습니다.",
    values,
  };
}

async function simple(formData: FormData, run: (supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, id: string) => PromiseLike<{ error: { code?: string; message: string } | null }>, ok: string): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return NEED_LOGIN;
  const id = formValue(formData, "id");
  const productId = formValue(formData, "productId");
  if (!UUID.test(id) || !UUID.test(productId)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  const { error } = await run(await createSupabaseServerClient(), id);
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider/products");
  revalidatePath(`/provider/products/${productId}`);
  return { status: "success", message: ok };
}

/** 심사 요청 취소 (심사 대기 → 작성 중) */
export async function withdrawProductVersionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return simple(formData, (s, id) => s.rpc("provider_withdraw_product_version", { p_version_id: id }), "심사 요청을 취소했습니다. 다시 고칠 수 있습니다.");
}

/** 수정본 만들기: 공개 중인 내용을 복사해 새 초안을 만든다. 승인 전까지 기존 공개 상품은 그대로 보입니다 */
export async function startProductRevisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return simple(formData, (s, id) => s.rpc("provider_start_product_revision", { p_product_id: id }), "수정본을 만들었습니다. 승인되기 전까지 기존 상품이 그대로 공개됩니다.");
}

/** 상품 보관·보관 해제 */
export async function setProductArchivedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const archive = formValue(formData, "archive") === "1";
  return simple(formData, (s, id) => s.rpc("provider_set_product_archived", { p_product_id: id, p_archived: archive }), archive ? "상품을 보관했습니다. 고객에게 보이지 않습니다." : "보관을 해제했습니다.");
}
