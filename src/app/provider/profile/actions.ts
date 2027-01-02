"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { PHOTO_BUCKET, workFile, workUrl } from "@/lib/storage/images";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/auth";
import { mateProfileSchema, workLinkSchema } from "@/lib/validation/provider-application";

const LOGIN: FormState = { status: "error", message: "로그인이 필요합니다." };
const active = async () => { const m = await getCurrentMember(); return m?.status === "active" ? m : null; };

/** 공개 소개 고치기. 승인된 메이트 본인인지는 DB 함수가 확인한다 */
export async function saveMateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await active())) return LOGIN;
  const parsed = mateProfileSchema.safeParse(Object.fromEntries(["headline", "bio", "career", "regions", "styleTags", "instagram"].map((k) => [k, formValue(formData, k)])));
  if (!parsed.success) return { status: "error", message: "표시된 항목을 확인해 주세요.", fieldErrors: fieldErrors(parsed.error) };
  const v = parsed.data;
  const { error } = await (await createSupabaseServerClient()).rpc("update_my_provider_profile", { p_headline: v.headline, p_bio: v.bio, p_career: v.career, p_regions: v.regions, p_style_tags: v.styleTags, p_instagram: v.instagram });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider", "layout");
  return { status: "success", message: "저장했습니다. 고객에게 바로 보입니다." };
}

/** 방금 올린 작업 사진을 포트폴리오에 더한다. 본인 폴더의 사진만 받는다 */
export async function addWorkPhotosAction(paths: string[]): Promise<{ added: number; message?: string }> {
  const member = await active();
  if (!member) return { added: 0, message: LOGIN.message };
  const own = (Array.isArray(paths) ? paths : []).filter((p) => typeof p === "string" && new RegExp(`^${member.id}/work-[0-9a-z-]+\\.(jpg|png|webp)$`).test(p)).slice(0, 10);
  const supabase = await createSupabaseServerClient();
  let added = 0;
  for (const path of own) { // 올린 순서를 지키려고 하나씩
    const { error } = await supabase.rpc("add_provider_portfolio_item", { p_kind: "photo", p_url: workUrl(PHOTO_BUCKET, path) ?? "", p_title: "", p_caption: "" });
    if (error) {
      await supabase.storage.from("product-photos").remove(own.slice(added)); // 더하지 못한 사진은 저장소에도 남기지 않는다
      revalidatePath("/provider", "layout");
      return { added, message: rpcErrorMessage(error) };
    }
    added++;
  }
  revalidatePath("/provider", "layout");
  return { added };
}

/** 작품 링크 더하기 (영상, 블로그, 인스타그램 등) */
export async function addWorkLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await active())) return LOGIN;
  const parsed = workLinkSchema.safeParse({ url: formValue(formData, "url"), title: formValue(formData, "title") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message };
  const { error } = await (await createSupabaseServerClient()).rpc("add_provider_portfolio_item", { p_kind: "case", p_url: parsed.data.url, p_title: parsed.data.title, p_caption: "" });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  revalidatePath("/provider", "layout");
  return { status: "success", message: "링크를 더했습니다." };
}

/** 작업 사진·링크 지우기. 본인 것인지는 DB 규칙이 확인한다 */
export async function deleteWorkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const member = await active();
  if (!member) return LOGIN;
  const supabase = await createSupabaseServerClient();
  const id = formValue(formData, "id");
  const { data: item } = await supabase.from("provider_portfolio_items").select("url").eq("id", id).eq("provider_id", member.id).maybeSingle();
  const { error } = await supabase.rpc("delete_provider_portfolio_item", { p_id: id });
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  const file = workFile(item?.url);
  if (file?.path.startsWith(`${member.id}/work-`)) await supabase.storage.from(file.bucket).remove([file.path]);
  revalidatePath("/provider", "layout");
  return { status: "success", message: "지웠습니다." };
}
