import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type TeamStatus = "invited" | "accepted" | "declined";
export const TEAM_STATUS_LABEL: Record<TeamStatus, string> = { invited: "수락 대기", accepted: "참여 중", declined: "거절함" };
export type TeamMember = { id: string; name: string; slug: string; category_name: string; role_note: string; status: TeamStatus };
/** 내 상품의 팀 구성원 (대표 메이트와 관리자만) */
export async function getProductTeam(productId: string): Promise<TeamMember[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_product_team", { p_product_id: productId });
  return (data ?? []) as TeamMember[];
}
export type TeamInvite = { id: string; product_title: string; lead_name: string; lead_slug: string; role_note: string; status: "invited" | "accepted"; created_at: string };
export async function getMyTeamInvites(): Promise<TeamInvite[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_team_invites");
  return (data ?? []) as TeamInvite[];
}
export type PublicTeamMember = { name: string; slug: string; headline: string; category_name: string; role_note: string };
/** 고객에게 보이는 팀 구성원 (수락했고 활동 중인 메이트만) */
export async function getPublicTeam(slug: string): Promise<PublicTeamMember[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("public_product_team", { p_slug: slug });
  return (data ?? []) as PublicTeamMember[];
}
