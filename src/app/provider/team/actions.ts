"use server";

import { revalidatePath } from "next/cache";

import { getCurrentMember } from "@/lib/auth/session";
import { formValue, type FormState } from "@/lib/forms";
import { rpcErrorMessage } from "@/lib/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function run(fn: string, args: Record<string, unknown>, ok: string, paths: string[]): Promise<FormState> {
  const member = await getCurrentMember();
  if (!member || member.status !== "active") return { status: "error", message: "로그인이 필요합니다." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc(fn as never, args as never);
  if (error) return { status: "error", message: rpcErrorMessage(error) };
  paths.forEach((p) => revalidatePath(p));
  return { status: "success", message: ok };
}

/** 프로필 주소 전체(https://…/providers/abc)나 끝부분(abc)을 모두 받는다 */
export async function inviteTeamMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const productId = formValue(formData, "productId");
  const slug = formValue(formData, "slug").trim().replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop() ?? "";
  if (!UUID.test(productId)) return { status: "error", message: "상품을 찾을 수 없습니다." };
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return { status: "error", message: "메이트 프로필 주소를 넣어 주세요." };
  return run("provider_invite_team_member", { p_product_id: productId, p_provider_slug: slug, p_role_note: formValue(formData, "role") }, "초대했습니다. 상대 메이트가 수락하면 고객에게 보입니다.", [`/provider/products/${productId}`]);
}

export async function respondTeamInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = formValue(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "초대를 찾을 수 없습니다." };
  const accept = formValue(formData, "accept") === "1";
  return run("provider_respond_team_invite", { p_id: id, p_accept: accept }, accept ? "팀 상품에 참여합니다." : "초대를 거절했습니다.", ["/provider/team"]);
}

export async function removeTeamMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = formValue(formData, "id");
  const productId = formValue(formData, "productId");
  if (!UUID.test(id)) return { status: "error", message: "구성원을 찾을 수 없습니다." };
  return run("provider_remove_team_member", { p_id: id }, "팀 구성에서 뺐습니다.", ["/provider/team", ...(UUID.test(productId) ? [`/provider/products/${productId}`] : [])]);
}
