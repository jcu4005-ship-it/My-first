import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { roleHome } from "@/lib/auth/role-home";
import { cleanInvite } from "@/lib/auth/social";

/**
 * 간편 로그인(카카오·네이버) 직후 어디로 보낼지:
 * 처음이면 가입 확인 화면(닉네임·약관·초대 코드), 이미 회원이면 내 화면. 관리자는 2단계 인증부터.
 */
export async function socialLandingPath(supabase: SupabaseClient, userId: string, nextPath: string, inviteRaw: string | null): Promise<string> {
  const { data: profile } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!profile) {
    const q = new URLSearchParams();
    const invite = cleanInvite(inviteRaw);
    if (invite) q.set("invite", invite);
    if (nextPath) q.set("next", nextPath);
    return `/signup/complete${q.size ? `?${q.toString()}` : ""}`;
  }
  const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  const landing = roleHome((roleRows ?? []).map((r) => r.role as string));
  return landing === "/admin" ? "/admin/mfa?next=%2Fadmin" : nextPath || landing;
}
